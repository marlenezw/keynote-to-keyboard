import { createServer } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";

import { EVENT, VIDEOS, MOMENTS, SECTIONS, BUDGET_MINUTES } from "./program-data.mjs";

const EXTENSION_DIR = dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = join(EXTENSION_DIR, "web");
const STATE_PATH = join(EXTENSION_DIR, "program.json");

const MIME = Object.freeze({
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".jpg": "image/jpeg",
    ".png": "image/png",
    ".svg": "image/svg+xml",
});

function defaults() {
    return JSON.parse(JSON.stringify(SECTIONS));
}

// Saved edits are merged over the defaults rather than replacing them, so a
// newer program-data.mjs can add sections without discarding someone's notes.
function loadSections() {
    if (!existsSync(STATE_PATH)) return defaults();
    try {
        const saved = JSON.parse(readFileSync(STATE_PATH, "utf8"));
        if (!Array.isArray(saved?.sections)) return defaults();
        return defaults().map((section) => {
            const match = saved.sections.find((candidate) => candidate.id === section.id);
            return match ? { ...section, ...match } : section;
        });
    } catch {
        return defaults();
    }
}

export function createProgramState() {
    return {
        event: EVENT,
        videos: VIDEOS,
        moments: MOMENTS,
        budget: BUDGET_MINUTES,
        sections: loadSections(),
        revision: 0,
    };
}

export async function startProgramServer(state) {
    const listeners = new Set();

    const broadcast = () => {
        const frame = `data: ${JSON.stringify({ revision: state.revision })}\n\n`;
        for (const listener of listeners) {
            try {
                listener.write(frame);
            } catch {
                listeners.delete(listener);
            }
        }
    };

    const persist = async () => {
        await writeFile(STATE_PATH, JSON.stringify({ sections: state.sections }, null, 2), "utf8");
    };

    const server = createServer(async (request, response) => {
        const send = (body, type, statusCode = 200) => {
            response.writeHead(statusCode, {
                "content-type": type,
                "cache-control": "no-store",
            });
            response.end(body);
        };
        const sendJson = (payload, statusCode = 200) =>
            send(JSON.stringify(payload), MIME[".json"], statusCode);

        const readBody = () =>
            new Promise((resolvePromise, rejectPromise) => {
                let raw = "";
                request.on("data", (chunk) => {
                    raw += chunk;
                    if (raw.length > 1_000_000) rejectPromise(new Error("payload too large"));
                });
                request.on("end", () => {
                    try {
                        resolvePromise(raw ? JSON.parse(raw) : {});
                    } catch (error) {
                        rejectPromise(error);
                    }
                });
                request.on("error", rejectPromise);
            });

        try {
            const url = new URL(request.url, "http://127.0.0.1");
            const path = url.pathname;

            if (path === "/" || path === "/index.html") {
                return send(await readFile(join(WEB_ROOT, "index.html")), MIME[".html"]);
            }

            if (path === "/api/program") {
                if (request.method === "POST") {
                    const body = await readBody();
                    if (Array.isArray(body.sections)) {
                        state.sections = body.sections;
                        state.revision += 1;
                        await persist();
                    }
                    return sendJson({ ok: true, revision: state.revision });
                }
                return sendJson({
                    event: state.event,
                    videos: state.videos,
                    moments: state.moments,
                    budget: state.budget,
                    sections: state.sections,
                    revision: state.revision,
                });
            }

            if (path === "/api/reset" && request.method === "POST") {
                state.sections = defaults();
                state.revision += 1;
                await persist();
                broadcast();
                return sendJson({ ok: true, sections: state.sections });
            }

            if (path === "/events") {
                response.writeHead(200, {
                    "content-type": "text/event-stream",
                    "cache-control": "no-store",
                    connection: "keep-alive",
                });
                response.write(`data: ${JSON.stringify({ revision: state.revision })}\n\n`);
                listeners.add(response);
                request.on("close", () => listeners.delete(response));
                return undefined;
            }

            // Static assets, confined to web/.
            const asset = normalize(path).replace(/^(\.\.[/\\])+/, "").replace(/^\/+/, "");
            const full = join(WEB_ROOT, asset);
            if (asset && full.startsWith(WEB_ROOT) && existsSync(full)) {
                return send(await readFile(full), MIME[extname(full)] || "application/octet-stream");
            }

            return send("Not found", "text/plain; charset=utf-8", 404);
        } catch (error) {
            return send(`Error: ${error?.message ?? error}`, "text/plain; charset=utf-8", 500);
        }
    });

    await new Promise((resolvePromise) => server.listen(0, "127.0.0.1", resolvePromise));
    const { port } = server.address();

    return {
        server,
        url: `http://127.0.0.1:${port}/`,
        refresh: () => {
            state.revision += 1;
            broadcast();
        },
        setSections: async (sections) => {
            state.sections = sections;
            state.revision += 1;
            await persist();
            broadcast();
            return state.sections;
        },
        stop: () => {
            for (const listener of listeners) listener.end();
            listeners.clear();
        },
    };
}
