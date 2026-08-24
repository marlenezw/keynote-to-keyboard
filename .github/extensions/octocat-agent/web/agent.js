const $ = (id) => document.getElementById(id);

const log = $("log");
const composer = $("composer");
const input = $("message");
const send = $("send");
const foot = $("foot");

let busy = false;
let board = { tasks: [], reports: [], automations: [] };

/* ---------- tabs ---------- */

const tabs = [...document.querySelectorAll(".tab")];
const panels = [...document.querySelectorAll(".panel")];

function showTab(wanted) {
    for (const tab of tabs) {
        const active = tab.dataset.tab === wanted;
        tab.classList.toggle("is-active", active);
        tab.setAttribute("aria-selected", String(active));
        if (active) {
            const dot = tab.querySelector(".dot");
            if (dot) dot.hidden = true;
        }
    }
    for (const panel of panels) {
        panel.classList.toggle("is-active", panel.dataset.panel === wanted);
    }
    if (wanted === "stack") renderStack();
}

function nudgeTab(wanted) {
    const tab = tabs.find((candidate) => candidate.dataset.tab === wanted);
    if (!tab || tab.classList.contains("is-active")) return;
    const dot = tab.querySelector(".dot");
    if (dot) dot.hidden = false;
}

for (const tab of tabs) {
    tab.addEventListener("click", () => showTab(tab.dataset.tab));
}

/* ---------- small builders ---------- */

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function relative(iso) {
    if (!iso) return "";
    const then = new Date(iso).getTime();
    if (Number.isNaN(then)) return iso;
    const minutes = Math.round((Date.now() - then) / 60_000);
    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    return `${Math.round(hours / 24)}d ago`;
}

function bubble(text, kind) {
    const node = document.createElement("div");
    node.className = `bubble ${kind}`;
    node.textContent = text;
    log.append(node);
    log.scrollTop = log.scrollHeight;
    return node;
}

function paint(state) {
    document.documentElement.style.setProperty("--accent", state.accent);
    $("name").textContent = state.name;
    $("role").textContent = state.role;
    $("tagline").textContent = state.tagline || "";
    const avatar = $("avatar");
    if (avatar.getAttribute("src") !== state.avatar) avatar.src = state.avatar;
    avatar.alt = `${state.name}, an Octocat`;
    document.title = `${state.name} - ${state.role}`;
}

const state = await fetch("/agent-state", { cache: "no-store" })
    .then((response) => (response.ok ? response.json() : null))
    .catch(() => null);

if (state) paint(state);

let name = state?.name || "Your agent";

const agent = await fetch("/agent/status", { cache: "no-store" })
    .then((response) => (response.ok ? response.json() : { available: false }))
    .catch(() => ({ available: false }));

if (agent.available) {
    bubble("Hi, how can I help?", "agent");
    foot.textContent = "Live agent - answers come from this Copilot session.";
} else {
    bubble(
        `${name} isn't connected here. Open this canvas from the Copilot app to talk to a live agent.`,
        "note",
    );
    foot.textContent = "Preview mode - no agent session attached.";
    input.disabled = true;
    send.disabled = true;
}

/**
 * One path to the agent, shared by the composer and by buttons in other tabs.
 * `echo` is what the person sees as their own message - a Run button says
 * something friendlier than the prompt it actually sends.
 */
async function ask(message, { echo = message } = {}) {
    if (busy) return;
    busy = true;
    showTab("chat");

    if (echo) bubble(echo, "you");
    input.disabled = true;
    send.disabled = true;

    const pending = bubble(`${name} is thinking…`, "agent thinking");

    // Real work - reading files, running tools, opening canvases - can take a
    // while. Say so, rather than leaving a silent bubble that reads as frozen.
    const nudges = [
        setTimeout(() => (pending.textContent = `${name} is working on it…`), 20_000),
        setTimeout(() => (pending.textContent = `${name} is still working - this one needs tools…`), 60_000),
    ];

    const reply = await fetch("/agent/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
    })
        .then((response) => response.json())
        .catch((error) => ({ error: error.message }));

    nudges.forEach(clearTimeout);
    pending.remove();
    if (reply.error) {
        bubble(`Something went wrong: ${reply.error}`, "note");
    } else {
        bubble(reply.content, "agent");
    }

    busy = false;
    input.disabled = false;
    send.disabled = false;
    input.focus();
    renderWeek();
}

composer.addEventListener("submit", (event) => {
    event.preventDefault();
    const message = input.value.trim();
    if (!message) return;
    input.value = "";
    ask(message);
});

// Saving SKILL.md repaints the canvas. The file the presenter edits and the
// face on screen are the same thing, with no rebuild step in between.
const events = new EventSource("/events");

events.addEventListener("identity", (event) => {
    const next = JSON.parse(event.data);
    paint(next);
    if (next.previousName && next.previousName !== next.name) {
        bubble(`${next.previousName} is now ${next.name}.`, "note");
    }
    name = next.name;
});

events.addEventListener("problem", (event) => {
    bubble(JSON.parse(event.data).message, "note");
});

/* ---------- week tab ---------- */

function renderTasks(into) {
    const open = board.tasks.filter((task) => task.status !== "done").length;

    const block = el("section", "block");
    const head = el("div", "block-head");
    head.append(el("h2", "block-title", "This week"));
    head.append(
        el(
            "span",
            "block-meta",
            board.tasks.length ? `${open} open of ${board.tasks.length}` : "",
        ),
    );
    block.append(head);

    if (!board.tasks.length) {
        block.append(
            el(
                "p",
                "empty",
                "No tasks yet. Ask your agent for the report from one of your automations and it will pull the to-dos out of it.",
            ),
        );
        into.append(block);
        return;
    }

    for (const task of board.tasks) {
        const row = el("button", `task${task.status === "done" ? " done" : ""}`);
        row.type = "button";
        row.setAttribute("aria-pressed", String(task.status === "done"));
        row.append(el("div", "tick", "✓"));

        const body = el("div", "task-body");
        body.append(el("div", "task-title", task.title));
        if (task.note) body.append(el("div", "task-note", task.note));

        const chips = el("div", "chips");
        if (task.due) chips.append(el("span", `chip ${task.tone}`, task.due));
        if (task.source) chips.append(el("span", "chip", task.source));
        if (chips.childElementCount) body.append(chips);

        row.append(body);
        // Optimistic toggle: the tick flips now, the server confirms after.
        row.addEventListener("click", async () => {
            row.classList.toggle("done");
            task.status = task.status === "done" ? "todo" : "done";
            row.setAttribute("aria-pressed", String(task.status === "done"));
            await fetch("/board/toggle", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: task.id }),
            }).catch(() => {});
        });
        block.append(row);
    }

    into.append(block);
}

function renderAutomations(into) {
    if (!board.automations.length) return;

    const block = el("section", "block");
    const head = el("div", "block-head");
    head.append(el("h2", "block-title", "Automations"));
    block.append(head);

    for (const automation of board.automations) {
        const row = el("div", "automation");
        const body = el("div", "automation-body");
        const nameRow = el("div", "automation-name", automation.name);
        if (automation.status === "failed") {
            nameRow.append(el("span", "pill failed", "last run failed"));
        }
        body.append(nameRow);
        const meta = [automation.schedule, automation.lastRunAt ? `ran ${relative(automation.lastRunAt)}` : ""]
            .filter(Boolean)
            .join(" · ");
        if (meta) body.append(el("div", "automation-meta", meta));
        row.append(body);

        const button = el("button", "ghost", "Run");
        button.type = "button";
        button.addEventListener("click", () =>
            ask(
                `Run my "${automation.name}" automation, then show me the result using the show_report canvas action and pull any to-dos out of it with set_tasks.`,
                { echo: `Run ${automation.name}` },
            ),
        );
        row.append(button);
        block.append(row);
    }

    into.append(block);
}

function renderReports(into) {
    if (!board.reports.length) return;

    for (const report of board.reports) {
        const block = el("section", "block");
        const card = el("article", "report");

        card.append(el("h3", "report-title", report.title));
        const sub = [report.subtitle, report.generatedAt ? relative(report.generatedAt) : ""]
            .filter(Boolean)
            .join(" · ");
        if (sub) card.append(el("p", "report-sub", sub));

        for (const section of report.sections) {
            const wrap = el("div", `section ${section.tone}`);
            wrap.append(el("div", "section-head", section.heading));
            for (const item of section.items) {
                const line = el("div", "line");
                line.append(el("div", "line-title", item.title));
                if (item.detail) line.append(el("div", "line-detail", item.detail));
                if (item.meta) line.append(el("div", "line-meta", item.meta));
                wrap.append(line);
            }
            card.append(wrap);
        }

        if (report.note) card.append(el("div", "caveat", report.note));
        block.append(card);
        into.append(block);
    }
}

function renderWeek() {
    const host = $("week");
    host.replaceChildren();
    renderTasks(host);
    renderAutomations(host);
    renderReports(host);
}

/* ---------- stack tab ---------- */

function stackNodes(payload) {
    // gh stack view --json has shifted shape across releases, so accept the
    // handful of keys it has used rather than pinning to one.
    const raw = payload?.branches || payload?.stack || payload?.entries || payload;
    return Array.isArray(raw) ? raw : [];
}

function stateOf(node) {
    const value = String(node.state || node.prState || node.status || "").toLowerCase();
    if (value.includes("merge")) return "merged";
    if (value.includes("queue")) return "queued";
    if (value.includes("open")) return "open";
    return "";
}

async function renderStack() {
    const host = $("stack");
    host.replaceChildren();

    const block = el("section", "block");
    const head = el("div", "block-head");
    head.append(el("h2", "block-title", "Stacked pull requests"));
    const refresh = el("button", "ghost", "Refresh");
    refresh.type = "button";
    refresh.disabled = true;
    head.append(refresh);
    block.append(head);
    block.append(el("p", "empty", "Reading your stack…"));
    host.append(block);

    const payload = await fetch("/stack", { cache: "no-store" })
        .then((response) => response.json())
        .catch((error) => ({ error: error.message }));

    block.replaceChildren();
    const head2 = el("div", "block-head");
    head2.append(el("h2", "block-title", "Stacked pull requests"));
    if (payload.branch) head2.append(el("span", "block-meta", payload.branch));
    const refresh2 = el("button", "ghost", "Refresh");
    refresh2.type = "button";
    refresh2.addEventListener("click", renderStack);
    head2.append(refresh2);
    block.append(head2);

    const nodes = stackNodes(payload.stack);

    if (payload.error || !nodes.length) {
        const note = el("p", "empty");
        note.append(
            document.createTextNode(
                payload.error || "No branches in this stack yet.",
            ),
        );
        block.append(note);

        const ask2 = el("button", "ghost", "Ask about stacked PRs");
        ask2.type = "button";
        ask2.style.marginTop = "10px";
        ask2.addEventListener("click", () =>
            ask("Explain how stacked PRs work in this repo and how I would start one.", {
                echo: "How do stacked PRs work here?",
            }),
        );
        block.append(ask2);
        return;
    }

    const rail = el("div", "rail");
    // Trunk at the bottom, newest work at the top - the way a stack is drawn.
    for (const node of [...nodes].reverse()) {
        const isCurrent = Boolean(node.current ?? node.isCurrent);
        const row = el("div", `node ${stateOf(node)}${isCurrent ? " current" : ""}`);

        const branch = node.branch || node.name || node.headRefName || "branch";
        const number = node.number ?? node.prNumber;
        row.append(el("div", "node-branch", number ? `${branch}  #${number}` : branch));

        const title = node.title || node.prTitle;
        if (title) row.append(el("div", "node-title", title));
        rail.append(row);
    }
    rail.append(el("div", "trunk", payload.stack?.trunk || payload.stack?.base || "main"));
    block.append(rail);
}

/* ---------- board wiring ---------- */

async function loadBoard() {
    board = await fetch("/board", { cache: "no-store" })
        .then((response) => response.json())
        .catch(() => board);
    renderWeek();
}

events.addEventListener("board", (event) => {
    board = JSON.parse(event.data);
    renderWeek();
    nudgeTab("week");
});

events.addEventListener("focus", (event) => {
    const { tab } = JSON.parse(event.data);
    // Only steal focus while the agent is still speaking; once the person has
    // taken over, a jumping tab is rude.
    if (busy) nudgeTab(tab);
    else showTab(tab);
});

await loadBoard();
