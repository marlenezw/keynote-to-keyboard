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

const EMPTY_BOARD = Object.freeze({
    tasks: [],
    reports: [],
    automations: [],
    inbox: [],
    updatedAt: null,
});
const MAX_REPORTS = 6;
const MAX_INBOX = 40;

const INBOX_KINDS = new Set(["stack", "pr", "run", "mention", "message", "note"]);
const INBOX_STATUS = new Set(["unread", "read", "done"]);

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

function normalizeInboxItem(item, index) {
    const kind = String(item?.kind || "note");
    const status = String(item?.status || "unread");
    const actions = Array.isArray(item?.actions) ? item.actions : [];
    return {
        id: String(item?.id || `inbox-${Date.now()}-${index}`),
        kind: INBOX_KINDS.has(kind) ? kind : "note",
        title: String(item?.title || "Untitled").slice(0, 240),
        summary: item?.summary ? String(item.summary).slice(0, 400) : "",
        detail: item?.detail ? String(item.detail).slice(0, 4000) : "",
        source: item?.source ? String(item.source).slice(0, 80) : "",
        tone: ["urgent", "soon", "calm"].includes(item?.tone) ? item.tone : "calm",
        status: INBOX_STATUS.has(status) ? status : "unread",
        receivedAt: item?.receivedAt ? String(item.receivedAt) : new Date().toISOString(),
        // Set on a `stack` card so the page can pull the live stack on expand
        // rather than trusting a snapshot the agent took minutes ago.
        stackBranch: item?.stackBranch ? String(item.stackBranch).slice(0, 200) : "",
        url: item?.url ? String(item.url).slice(0, 500) : "",
        actions: actions.slice(0, 4).map((action) => ({
            label: String(action?.label || "Ask").slice(0, 40),
            prompt: String(action?.prompt || "").slice(0, 1000),
        })).filter((action) => action.prompt),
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
    const empty = () => ({ ...EMPTY_BOARD, tasks: [], reports: [], automations: [], inbox: [] });
    if (!existsSync(BOARD_PATH)) return empty();
    try {
        const saved = JSON.parse(readFileSync(BOARD_PATH, "utf8"));
        return {
            tasks: (saved.tasks || []).map(normalizeTask),
            reports: (saved.reports || []).map(normalizeReport),
            automations: (saved.automations || []).map(normalizeAutomation),
            inbox: (saved.inbox || []).map(normalizeInboxItem),
            updatedAt: saved.updatedAt || null,
        };
    } catch {
        // A corrupt board should never stop the canvas opening mid-demo.
        return empty();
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

// `gh stack view --json` only ever reports the *current* branch's stack, so a
// card that names its own branch has to be answered another way: walk the PR
// base chain. That also works for stacks this clone never created locally.
async function stackFromPullRequests(branch) {
    const { stdout } = await run(
        "gh",
        [
            "pr",
            "list",
            "--state",
            "all",
            "--limit",
            "100",
            "--json",
            "number,url,state,headRefName,baseRefName,isDraft",
        ],
        { cwd: REPO_ROOT, timeout: 20_000, maxBuffer: 4 * 1024 * 1024 },
    );

    const byHead = new Map();
    const byBase = new Map();
    for (const pr of JSON.parse(stdout)) {
        // Keep the newest PR per branch if a branch was reopened.
        if (!byHead.has(pr.headRefName)) byHead.set(pr.headRefName, pr);
        if (!byBase.has(pr.baseRefName)) byBase.set(pr.baseRefName, pr);
    }

    const chain = [];
    const seen = new Set();

    // Walk down to the trunk...
    let cursor = branch;
    while (cursor && byHead.has(cursor) && !seen.has(cursor)) {
        seen.add(cursor);
        const pr = byHead.get(cursor);
        chain.unshift(pr);
        cursor = pr.baseRefName;
    }
    if (!chain.length) return null;

    // ...then up to the top, so naming any layer shows the whole stack.
    cursor = chain[chain.length - 1].headRefName;
    while (cursor && byBase.has(cursor) && !seen.has(byBase.get(cursor).headRefName)) {
        const pr = byBase.get(cursor);
        seen.add(pr.headRefName);
        chain.push(pr);
        cursor = pr.headRefName;
    }
    return {
        trunk: chain[0].baseRefName,
        currentBranch: branch,
        branches: chain.map((pr) => ({
            name: pr.headRefName,
            isCurrent: pr.headRefName === branch,
            isMerged: pr.state === "MERGED",
            isQueued: false,
            needsRebase: false,
            pr: {
                number: pr.number,
                url: pr.url,
                state: pr.isDraft ? "DRAFT" : pr.state,
            },
        })),
    };
}

async function readStack(wanted = "") {
    let current = "";
    try {
        const { stdout } = await run("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
            cwd: REPO_ROOT,
            timeout: 5_000,
        });
        current = stdout.trim();
    } catch {
        /* branch is a nicety, not a requirement */
    }

    // A card can name the branch its stack lives on, so expanding an old card
    // still shows the right stack even after you have moved on. Reject anything
    // that git would not accept as a ref, and anything `gh` could read as a flag.
    const target =
        /^[\w.][\w./-]{0,199}$/.test(wanted) && !wanted.includes("..") ? wanted : "";
    const branch = target || current;

    // Local state is richer (it knows about needsRebase), so prefer it whenever
    // the question is about the branch we are actually standing on.
    if (branch === current) {
        try {
            const { stdout } = await run("gh", ["stack", "view", "--json"], {
                cwd: REPO_ROOT,
                timeout: 20_000,
                maxBuffer: 2 * 1024 * 1024,
            });
            return { branch, stack: JSON.parse(stdout), error: null };
        } catch {
            /* fall through to the PR chain */
        }
    }

    try {
        const stack = await stackFromPullRequests(branch);
        if (stack) return { branch, stack, error: null };
        return {
            branch,
            stack: null,
            error: `No pull request opens from \`${branch}\`, so there is no stack to draw yet.`,
            recoverable: true,
        };
    } catch (error) {
        return {
            branch,
            stack: null,
            error: String(error?.stderr || error?.message || "").trim() ||
                "Could not read the stack.",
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
        let query = new URLSearchParams();
        try {
            const parsed = new URL(request.url, "http://127.0.0.1");
            pathname = decodeURIComponent(parsed.pathname);
            query = parsed.searchParams;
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

            if (pathname === "/inbox/status") {
                if (request.method !== "POST") return send("Method not allowed", "text/plain", 405);
                const { id, status } = JSON.parse((await readBody(request)) || "{}");
                const item = board.inbox.find((candidate) => candidate.id === id);
                if (!item) return sendJson({ error: "Unknown item." }, 404);
                if (!INBOX_STATUS.has(status)) return sendJson({ error: "Unknown status." }, 400);
                item.status = status;
                await saveBoard(board);
                broadcast("board", board);
                return sendJson({ ok: true, status: item.status });
            }

            if (pathname === "/inbox/dismiss") {
                if (request.method !== "POST") return send("Method not allowed", "text/plain", 405);
                const { id } = JSON.parse((await readBody(request)) || "{}");
                const before = board.inbox.length;
                board.inbox = board.inbox.filter((candidate) => candidate.id !== id);
                if (board.inbox.length === before) return sendJson({ error: "Unknown item." }, 404);
                await saveBoard(board);
                broadcast("board", board);
                return sendJson({ ok: true });
            }

            if (pathname === "/stack") {
                return sendJson(await readStack(query.get("branch") || ""));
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
        addInbox: async (items) => {
            const incoming = (Array.isArray(items) ? items : [items]).map(normalizeInboxItem);
            // Re-delivering a card replaces the old one and floats it back to
            // the top, so an agent can update a card in place as work moves on.
            const ids = new Set(incoming.map((item) => item.id));
            board.inbox = [...incoming, ...board.inbox.filter((item) => !ids.has(item.id))].slice(
                0,
                MAX_INBOX,
            );
            await publishBoard();
            return incoming.length;
        },
        setInbox: async (items) => {
            board.inbox = (Array.isArray(items) ? items : [])
                .map(normalizeInboxItem)
                .slice(0, MAX_INBOX);
            await publishBoard();
            return board.inbox.length;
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
