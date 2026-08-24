import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { readFile, stat, mkdir, writeFile } from "node:fs/promises";
import { readFileSync, statSync, watchFile, unwatchFile, existsSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { homedir } from "node:os";
import { promisify } from "node:util";

const run = promisify(execFile);

const EXTENSION_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(EXTENSION_DIR, "../../..");
const WEB_ROOT = join(EXTENSION_DIR, "web");
const FONT_ROOT = join(REPO_ROOT, "preview", "fonts");

// Tasks and reports live outside the repo history on purpose - they are a
// participant's real work, not workshop content. `agent/` is gitignored.
const BOARD_PATH = join(REPO_ROOT, "agent", "canvas-board.json");

// The skill file is the single source of truth for the workshop: the presenter
// edits SKILL.md, not a config file, so the thing they change is the same thing
// the agent reads.
export const SKILL_PATH = join(
    REPO_ROOT,
    ".github",
    "skills",
    "create-octocat-agent",
    "SKILL.md",
);

const MIME = Object.freeze({
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".jpeg": "image/jpeg",
    ".jpg": "image/jpeg",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".woff2": "font/woff2",
});

// The avatar is the only file this canvas reads from outside its own folder,
// and only ever the one path the skill handed us.
const AVATAR_TYPES = new Set([".png", ".svg", ".jpg", ".jpeg"]);
const WEB_ASSETS = new Set(["agent.css", "agent.js"]);
const FONT_ASSETS = new Set([
    "MonaSans-Regular.woff2",
    "MonaSans-ExtraBold.woff2",
    "MonaspaceNeon-SemiBold.woff2",
]);

const HEX = /^#[0-9a-fA-F]{6}$/;

export const DEFAULT_ACCENT = "#583AF7";

function expandHome(value) {
    if (value === "~") return homedir();
    if (value.startsWith("~/")) return join(homedir(), value.slice(2));
    return value;
}

export function resolveAvatarPath(value) {
    const expanded = expandHome(String(value).trim());
    return isAbsolute(expanded) ? expanded : resolve(REPO_ROOT, expanded);
}

export function createAgentState(input = {}) {
    if (!input.avatarPath || typeof input.avatarPath !== "string") {
        throw new Error("avatarPath is required - point it at the Octocat image you saved.");
    }

    const avatarPath = resolveAvatarPath(input.avatarPath);
    const extension = extname(avatarPath).toLowerCase();
    if (!AVATAR_TYPES.has(extension)) {
        throw new Error(
            `Unsupported avatar type "${extension || "none"}". Use one of: ${[...AVATAR_TYPES].join(", ")}.`,
        );
    }

    const accent = input.accent?.trim() || DEFAULT_ACCENT;
    if (!HEX.test(accent)) throw new Error("accent must be a #RRGGBB hex value.");

    return {
        agentName: input.agentName?.trim() || "Mona",
        role: input.role?.trim() || "Work assistant",
        tagline: input.tagline?.trim() || "",
        accent: accent.toUpperCase(),
        avatarPath,
        avatarMime: MIME[extension],
        revision: 0,
    };
}

function agentStatePayload(state) {
    return {
        name: state.agentName,
        role: state.role,
        tagline: state.tagline,
        accent: state.accent,
        // Cache-bust on the resolved path so a new Octocat actually repaints.
        avatar: `/avatar?v=${encodeURIComponent(basename(state.avatarPath))}-${state.revision}`,
    };
}

/**
 * Reads the presenter-editable yaml block out of the skill. Mirrors
 * skill-settings.js from the keycap workshop so both surfaces parse alike.
 */
export function readSkillSettings(skillPath = SKILL_PATH) {
    const source = readFileSync(skillPath, "utf8");
    const block = source.match(/```ya?ml\s*\n([\s\S]*?)```/);
    if (!block) {
        throw new Error(`No \`\`\`yaml block found in ${skillPath}.`);
    }

    const settings = {};
    for (const line of block[1].split("\n")) {
        const entry = line.match(/^\s*([A-Za-z_][\w-]*)\s*:\s*(.*?)\s*$/);
        if (!entry) continue;
        settings[entry[1]] = entry[2].replace(/^["']|["']$/g, "").trim();
    }

    const lower = {};
    for (const key of Object.keys(settings)) lower[key.toLowerCase()] = settings[key];

    return {
        agentName: settings.name || "",
        avatarPath: settings.avatar || "",
        role: settings.role || "",
        tagline: settings.tagline || "",
        accent: lower.accent || "",
    };
}

async function readableAvatar(path) {
    let details;
    try {
        details = await stat(path);
    } catch {
        throw new Error(`No image at ${path}. Save your Octocat first, then pass that path.`);
    }
    if (!details.isFile()) throw new Error(`Avatar path is not a file: ${path}`);
}

/* ---------------------------------------------------------------------------
 * Board: the Week tab's data.
 *
 * The agent owns what goes in here - it runs the automation, reads the result,
 * and pushes tasks and reports in through canvas actions. The page only ever
 * renders. Persisting to disk is what makes the tab feel like a place you
 * return to rather than a message that scrolled past.
 * ------------------------------------------------------------------------- */

const EMPTY_BOARD = Object.freeze({ tasks: [], reports: [], automations: [], updatedAt: null });
const MAX_REPORTS = 6;

function normalizeTask(task, index) {
    return {
        id: String(task?.id || `task-${index}`),
        title: String(task?.title || "Untitled task").slice(0, 240),
        note: task?.note ? String(task.note).slice(0, 600) : "",
        due: task?.due ? String(task.due).slice(0, 60) : "",
        source: task?.source ? String(task.source).slice(0, 80) : "",
        tone: ["urgent", "soon", "calm"].includes(task?.tone) ? task.tone : "calm",
        status: task?.status === "done" ? "done" : "todo",
    };
}

function normalizeReport(report) {
    const sections = Array.isArray(report?.sections) ? report.sections : [];
    return {
        id: String(report?.id || report?.automation || `report-${Date.now()}`),
        title: String(report?.title || "Report"),
        subtitle: report?.subtitle ? String(report.subtitle) : "",
        automation: report?.automation ? String(report.automation) : "",
        generatedAt: report?.generatedAt ? String(report.generatedAt) : new Date().toISOString(),
        note: report?.note ? String(report.note) : "",
        sections: sections.slice(0, 12).map((section) => ({
            heading: String(section?.heading || "Section"),
            tone: ["urgent", "soon", "calm"].includes(section?.tone) ? section.tone : "calm",
            items: (Array.isArray(section?.items) ? section.items : []).slice(0, 30).map((item) => ({
                title: String(item?.title || ""),
                detail: item?.detail ? String(item.detail) : "",
                meta: item?.meta ? String(item.meta) : "",
            })),
        })),
    };
}

function normalizeAutomation(automation) {
    const status = String(automation?.status || "");
    return {
        id: String(automation?.id || automation?.name || "automation"),
        name: String(automation?.name || "Automation"),
        schedule: automation?.schedule ? String(automation.schedule) : "",
        lastRunAt: automation?.lastRunAt ? String(automation.lastRunAt) : "",
        status: ["completed", "failed", "running"].includes(status) ? status : "",
        enabled: automation?.enabled !== false,
    };
}

function loadBoard() {
    if (!existsSync(BOARD_PATH)) return { ...EMPTY_BOARD, tasks: [], reports: [], automations: [] };
    try {
        const saved = JSON.parse(readFileSync(BOARD_PATH, "utf8"));
        return {
            tasks: (saved.tasks || []).map(normalizeTask),
            reports: (saved.reports || []).map(normalizeReport),
            automations: (saved.automations || []).map(normalizeAutomation),
            updatedAt: saved.updatedAt || null,
        };
    } catch {
        // A corrupt board should never stop the canvas opening mid-demo.
        return { ...EMPTY_BOARD, tasks: [], reports: [], automations: [] };
    }
}

async function saveBoard(board) {
    board.updatedAt = new Date().toISOString();
    await mkdir(dirname(BOARD_PATH), { recursive: true });
    await writeFile(BOARD_PATH, `${JSON.stringify(board, null, 2)}\n`, "utf8");
}

/* ---------------------------------------------------------------------------
 * Stack: read straight from `gh stack view --json`.
 *
 * This tab does not go through the agent. The point of the demo is that it is
 * your real stack, refreshed on demand, not a picture of one.
 * ------------------------------------------------------------------------- */

async function readStack() {
    let branch = "";
    try {
        const { stdout } = await run("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
            cwd: REPO_ROOT,
            timeout: 5_000,
        });
        branch = stdout.trim();
    } catch {
        /* branch is a nicety, not a requirement */
    }

    try {
        const { stdout } = await run("gh", ["stack", "view", "--json"], {
            cwd: REPO_ROOT,
            timeout: 20_000,
            maxBuffer: 2 * 1024 * 1024,
        });
        return { branch, stack: JSON.parse(stdout), error: null };
    } catch (error) {
        const detail = String(error?.stderr || error?.message || "").trim();
        const notStacked = /not part of a stack|no stack/i.test(detail);
        return {
            branch,
            stack: null,
            error: notStacked
                ? `This branch isn't part of a stack yet. Run \`gh stack init\` to start one.`
                : detail || "Could not read the stack.",
            recoverable: notStacked,
        };
    }
}

function readBody(request, limit = 512 * 1024) {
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
 * @param state    agent state from createAgentState
 * @param askAgent optional (message) => Promise<string>. When present the agent
 *                 is live in the canvas. When absent the page says so rather
 *                 than pretending to answer.
 */
export async function startAgentServer(state, askAgent = null) {
    await readableAvatar(state.avatarPath);

    const board = loadBoard();

    // Open SSE connections. The page holds one and repaints whenever the
    // presenter saves SKILL.md, so the edit and the canvas never drift.
    const listeners = new Set();
    const broadcast = (event, payload) => {
        const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
        for (const listener of listeners) {
            try {
                listener.write(frame);
            } catch {
                listeners.delete(listener);
            }
        }
    };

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
                return send(await readFile(join(WEB_ROOT, "index.html")), MIME[".html"]);
            }
            if (pathname === "/agent-state") {
                return sendJson(agentStatePayload(state));
            }
            if (pathname === "/events") {
                response.writeHead(200, {
                    "Cache-Control": "no-store",
                    "Content-Type": "text/event-stream; charset=utf-8",
                    Connection: "keep-alive",
                });
                response.write(": connected\n\n");
                listeners.add(response);
                request.on("close", () => listeners.delete(response));
                return;
            }
            if (pathname === "/avatar") {
                return send(await readFile(state.avatarPath), state.avatarMime);
            }
            if (pathname === "/agent/status") {
                return sendJson({
                    available: Boolean(askAgent),
                    reason: askAgent ? "canvas" : "preview",
                });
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

            if (pathname === "/board") {
                return sendJson(board);
            }

            if (pathname === "/board/toggle") {
                if (request.method !== "POST") return send("Method not allowed", "text/plain", 405);
                const { id } = JSON.parse((await readBody(request)) || "{}");
                const task = board.tasks.find((candidate) => candidate.id === id);
                if (!task) return sendJson({ error: "Unknown task." }, 404);
                task.status = task.status === "done" ? "todo" : "done";
                await saveBoard(board);
                broadcast("board", board);
                return sendJson({ ok: true, status: task.status });
            }

            if (pathname === "/stack") {
                return sendJson(await readStack());
            }

            if (pathname.startsWith("/fonts/")) {
                const name = basename(pathname);
                if (!FONT_ASSETS.has(name)) return send("Not found", "text/plain", 404);
                return send(await readFile(join(FONT_ROOT, name)), MIME[".woff2"]);
            }

            const asset = basename(pathname);
            if (WEB_ASSETS.has(asset)) {
                return send(await readFile(join(WEB_ROOT, asset)), MIME[extname(asset)]);
            }

            return send("Not found", "text/plain", 404);
        } catch (error) {
            return send(`Canvas asset error: ${error.message}`, "text/plain; charset=utf-8", 500);
        }
    });

    // A reply that does real work can outlive Node's 5-minute default request
    // timeout, and SSE connections are open-ended by design. Both need lifting.
    server.requestTimeout = 0;
    server.headersTimeout = 0;
    server.timeout = 0;

    await new Promise((resolvePromise, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolvePromise);
    });

    // Polling rather than fs.watch: editors save atomically via rename, which
    // silently breaks an fs.watch handle on macOS partway through a demo.
    const applySkillEdit = () => {
        let edited;
        try {
            edited = readSkillSettings();
        } catch (error) {
            return broadcast("problem", { message: error.message });
        }

        let candidate;
        try {
            candidate = createAgentState({
                agentName: edited.agentName || state.agentName,
                role: edited.role || state.role,
                tagline: edited.tagline,
                accent: edited.accent || state.accent,
                avatarPath: edited.avatarPath || state.avatarPath,
            });
        } catch (error) {
            return broadcast("problem", { message: error.message });
        }

        // A half-typed or not-yet-saved image path should never blank the face.
        try {
            statSync(candidate.avatarPath);
        } catch {
            broadcast("problem", {
                message: `No image at ${candidate.avatarPath} - keeping the current face.`,
            });
            candidate.avatarPath = state.avatarPath;
            candidate.avatarMime = state.avatarMime;
        }

        const unchanged =
            candidate.agentName === state.agentName &&
            candidate.role === state.role &&
            candidate.tagline === state.tagline &&
            candidate.accent === state.accent &&
            candidate.avatarPath === state.avatarPath;
        if (unchanged) return;

        const previousName = state.agentName;
        Object.assign(state, candidate, { revision: state.revision + 1 });
        broadcast("identity", { ...agentStatePayload(state), previousName });
    };

    watchFile(SKILL_PATH, { interval: 300 }, applySkillEdit);

    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;

    // The agent pushes into these; the page only ever renders what lands here.
    const publishBoard = async () => {
        await saveBoard(board);
        broadcast("board", board);
    };

    return {
        server,
        url: `http://127.0.0.1:${port}/`,
        refresh: () => broadcast("identity", agentStatePayload(state)),
        board,
        setTasks: async (tasks) => {
            board.tasks = (Array.isArray(tasks) ? tasks : []).map(normalizeTask);
            await publishBoard();
            return board.tasks.length;
        },
        setAutomations: async (automations) => {
            board.automations = (Array.isArray(automations) ? automations : []).map(
                normalizeAutomation,
            );
            await publishBoard();
            return board.automations.length;
        },
        showReport: async (report) => {
            const next = normalizeReport(report);
            // Re-running an automation replaces its previous report rather than
            // stacking duplicates, so the tab stays readable across a demo.
            board.reports = [next, ...board.reports.filter((old) => old.id !== next.id)].slice(
                0,
                MAX_REPORTS,
            );
            await publishBoard();
            broadcast("focus", { tab: "week", reportId: next.id });
            return next.id;
        },
        focusTab: (tab) => broadcast("focus", { tab }),
        stopWatching: () => {
            unwatchFile(SKILL_PATH, applySkillEdit);
            for (const listener of listeners) listener.end();
            listeners.clear();
        },
    };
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
        avatarPath: values.avatar,
        agentName: values.name,
        role: values.role,
        tagline: values.tagline,
        accent: values.accent,
    };
}

const isDirectExecution =
    process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectExecution) {
    const state = createAgentState(parseStandaloneArgs(process.argv.slice(2)));
    const { server, url } = await startAgentServer(state);
    process.stdout.write(`${url}\n`);
    const close = () => server.close(() => process.exit(0));
    process.once("SIGINT", close);
    process.once("SIGTERM", close);
}
