import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { basename, dirname, extname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const EXTENSION_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(EXTENSION_DIR, "../../..");
const PREVIEW_ROOT = join(REPO_ROOT, "preview");
const CLAIM_ROOT = join(PREVIEW_ROOT, "claim");

export const THEMES = Object.freeze({
    "debug-duck": {
        capColor: "#FFD200",
        legendColor: "#C05200",
        label: "Debug Duck",
        blurb: "The Universe rubber duck. Yellow cap, burnt-orange legend.",
    },
    ripple: {
        capColor: "#583AF7",
        legendColor: "#5FED83",
        label: "Ripple",
        blurb: "Universe wave bands flowing across the cap.",
    },
    midnight: {
        capColor: "#180E27",
        legendColor: "#AE85FF",
        label: "Midnight Universe",
        blurb: "A deep midnight cap under a lilac constellation.",
    },
});

const MIME = Object.freeze({
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".stl": "model/stl",
    ".webm": "video/webm",
    ".woff2": "font/woff2",
});

// Only these files are ever readable over the canvas server. The canvas serves
// the same page the browser preview serves, so the two surfaces cannot drift.
const CLAIM_ASSETS = new Set(["claim.css", "claim.js"]);
const VENDOR_ASSETS = new Set([
    "three.module.min.js",
    "three.core.min.js",
    "OrbitControls.js",
    "STLLoader.js",
]);
const FONT_ASSETS = new Set([
    "MonaSans-Regular.woff2",
    "MonaSans-ExtraBold.woff2",
    "MonaspaceNeon-SemiBold.woff2",
]);
const MEDIA_ASSETS = new Set(["mona-hearteyes.webm", "mona-poster.png", "claim-qr.png"]);

const HEX = /^#[0-9a-fA-F]{6}$/;
function optionalHex(value, label) {
    if (value === undefined || value === null || value === "") return null;
    if (typeof value !== "string" || !HEX.test(value)) {
        throw new Error(`${label} must be a #RRGGBB hex value.`);
    }
    return value.toUpperCase();
}

export function createClaimState(input = {}) {
    if (!input.stlPath || typeof input.stlPath !== "string") {
        throw new Error("stlPath is required.");
    }
    const themeId = input.themeId || "debug-duck";
    if (!THEMES[themeId]) {
        throw new Error(
            `Unknown theme "${themeId}". Choose exactly one of: ${Object.keys(THEMES).join(", ")}.`,
        );
    }
    if (Boolean(input.orderId) !== Boolean(input.claimCode)) {
        throw new Error("orderId and claimCode must be provided together.");
    }

    const theme = THEMES[themeId];
    const capColor = optionalHex(input.capColor, "capColor") || theme.capColor;
    const legendColor = optionalHex(input.legendColor, "legendColor") || theme.legendColor;
    const themeLabel = input.themeLabel?.trim() || theme.label;
    const custom = capColor !== theme.capColor || legendColor !== theme.legendColor || themeLabel !== theme.label;

    return {
        ownerName: input.ownerName?.trim() || "Your Name",
        themeId,
        theme,
        themeLabel,
        capColor,
        legendColor,
        custom,
        stlPath: isAbsolute(input.stlPath) ? input.stlPath : resolve(REPO_ROOT, input.stlPath),
        order:
            input.orderId && input.claimCode
                ? {
                      orderId: input.orderId,
                      claimCode: input.claimCode,
                      status: "demo-confirmed",
                  }
                : null,
    };
}

// Shaped to match exactly what preview/claim/claim.js expects, so one page
// renders identically in the browser preview and in the desktop canvas.
function claimStatePayload(state) {
    return {
        owner: state.ownerName,
        themeId: state.themeId,
        themeLabel: state.themeLabel,
        blurb: state.theme.blurb,
        capColor: state.capColor,
        legendColor: state.legendColor,
        custom: Boolean(state.custom),
        file: basename(state.stlPath),
        orderId: state.order?.orderId || "awaiting claim",
        claimCode: state.order?.claimCode || "--------",
        status: state.order?.status || "pending",
    };
}

async function readableStl(path) {
    const details = await stat(path);
    if (!details.isFile()) throw new Error(`STL path is not a file: ${path}`);
    await readFile(path);
}

function readBody(request, limit = 8 * 1024) {
    return new Promise((resolvePromise, reject) => {
        let raw = "";
        request.on("data", (chunk) => {
            raw += chunk;
            if (raw.length > limit) {
                reject(new Error("Request body too large."));
                request.destroy();
            }
        });
        request.on("end", () => resolvePromise(raw));
        request.on("error", reject);
    });
}

/**
 * @param state    claim state from createClaimState
 * @param askAgent optional (message) => Promise<string>. When present, Mona is
 *                 live in the canvas. When absent, the page falls back to the
 *                 "install the app" script, exactly like the browser preview does.
 */
export async function startClaimServer(state, askAgent = null) {
    await readableStl(state.stlPath);

    const server = createServer(async (request, response) => {
        const send = (body, type, statusCode = 200) => {
            const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body);
            response.writeHead(statusCode, {
                "Cache-Control": "no-store",
                "Content-Length": buffer.length,
                "Content-Type": type,
            });
            response.end(buffer);
        };
        const sendJson = (payload, statusCode = 200) =>
            send(JSON.stringify(payload), MIME[".json"], statusCode);

        let pathname;
        try {
            pathname = decodeURIComponent(new URL(request.url, "http://127.0.0.1").pathname);
        } catch {
            return send("Malformed request URL", "text/plain; charset=utf-8", 400);
        }

        try {
            if (pathname === "/" || pathname === "/index.html") {
                return send(await readFile(join(CLAIM_ROOT, "index.html")), MIME[".html"]);
            }
            if (pathname === "/claim-state") {
                return sendJson(claimStatePayload(state));
            }
            if (pathname === "/agent/status") {
                return sendJson({ available: Boolean(askAgent), reason: askAgent ? "canvas" : "preview" });
            }
            if (pathname === "/agent/chat") {
                if (request.method !== "POST") return send("Method not allowed", "text/plain", 405);
                if (!askAgent) return sendJson({ error: "No agent session attached." }, 503);
                const { message } = JSON.parse((await readBody(request)) || "{}");
                if (!message || typeof message !== "string") {
                    return sendJson({ error: "A message is required." }, 400);
                }
                try {
                    return sendJson({ content: await askAgent(message) });
                } catch (error) {
                    return sendJson({ error: error.message }, 500);
                }
            }
            if (pathname.startsWith("/out/")) {
                const name = basename(pathname);
                if (name !== basename(state.stlPath)) return send("Not found", "text/plain", 404);
                return send(await readFile(state.stlPath), MIME[".stl"]);
            }

            const folders = [
                ["/vendor/", "vendor", VENDOR_ASSETS],
                ["/fonts/", "fonts", FONT_ASSETS],
                ["/media/", "media", MEDIA_ASSETS],
            ];
            for (const [prefix, folder, allowed] of folders) {
                if (!pathname.startsWith(prefix)) continue;
                const name = basename(pathname);
                if (!allowed.has(name)) return send("Not found", "text/plain", 404);
                const file = join(PREVIEW_ROOT, folder, name);
                return send(await readFile(file), MIME[extname(file)] || "application/octet-stream");
            }

            const claimAsset = basename(pathname);
            if (CLAIM_ASSETS.has(claimAsset)) {
                const file = join(CLAIM_ROOT, claimAsset);
                return send(await readFile(file), MIME[extname(file)]);
            }

            return send("Not found", "text/plain", 404);
        } catch (error) {
            return send(`Canvas asset error: ${error.message}`, "text/plain; charset=utf-8", 500);
        }
    });

    await new Promise((resolvePromise, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolvePromise);
    });
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    return { server, url: `http://127.0.0.1:${port}/` };
}

function parseStandaloneArgs(argv) {
    const values = {};
    for (let index = 0; index < argv.length; index += 2) {
        const key = argv[index]?.replace(/^--/, "");
        const value = argv[index + 1];
        if (!key || value === undefined) {
            throw new Error("Standalone arguments must be --name value pairs.");
        }
        values[key] = value;
    }
    return {
        stlPath: values.stl,
        ownerName: values.owner || "Your Name",
        themeId: values.theme || "debug-duck",
        capColor: values.cap,
        legendColor: values.legend,
        themeLabel: values.label,
        orderId: values.order,
        claimCode: values.claim,
    };
}

const isDirectExecution =
    process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectExecution) {
    const state = createClaimState(parseStandaloneArgs(process.argv.slice(2)));
    const { server, url } = await startClaimServer(state);
    process.stdout.write(`${url}\n`);
    const close = () => server.close(() => process.exit(0));
    process.once("SIGINT", close);
    process.once("SIGTERM", close);
}
