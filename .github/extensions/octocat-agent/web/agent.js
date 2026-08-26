const $ = (id) => document.getElementById(id);

const log = $("log");
const composer = $("composer");
const input = $("message");
const send = $("send");
const foot = $("foot");

let busy = false;
let board = { tasks: [], reports: [], automations: [], inbox: [] };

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
    if (wanted === "inbox") renderInbox();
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

/* ---------- inbox tab ---------- */

// Which cards are open. Kept outside the render so a live board update never
// slams a card shut while someone is reading it.
const expanded = new Set();

const KIND_LABEL = {
    stack: "stack",
    pr: "pull request",
    run: "automation",
    mention: "mention",
    message: "message",
    note: "note",
};

function stackBranches(payload) {
    // gh stack view --json returns { trunk, currentBranch, branches: [...] }.
    // Older builds used other keys, so fall back rather than render nothing.
    const raw = payload?.branches || payload?.stack || payload?.entries || payload;
    return Array.isArray(raw) ? raw : [];
}

function stateOf(node) {
    if (node.isMerged) return "merged";
    if (node.isQueued) return "queued";
    const value = String(node.pr?.state || node.state || node.prState || "").toLowerCase();
    if (value.includes("merge")) return "merged";
    if (value.includes("draft")) return "draft";
    if (value.includes("open")) return "open";
    return "";
}

function stackRail(payload) {
    const wrap = el("div", "card-stack");
    const nodes = stackBranches(payload.stack);

    if (payload.error || !nodes.length) {
        wrap.append(el("p", "empty", payload.error || "No branches in this stack yet."));
        return wrap;
    }

    const rail = el("div", "rail");
    // Trunk at the bottom, newest work at the top - the way a stack is drawn.
    for (const node of [...nodes].reverse()) {
        const isCurrent = Boolean(node.isCurrent ?? node.current);
        const row = el("div", `node ${stateOf(node)}${isCurrent ? " current" : ""}`);
        const branch = node.name || node.branch || node.headRefName || "branch";
        const number = node.pr?.number ?? node.number;
        const label = number ? `${branch}  #${number}` : branch;
        if (node.pr?.url) {
            // Every layer is reachable, not just whichever one the card names.
            const link = el("a", "node-branch node-link", label);
            link.href = node.pr.url;
            link.target = "_blank";
            link.rel = "noreferrer";
            row.append(link);
        } else {
            row.append(el("div", "node-branch", label));
        }
        if (node.needsRebase) row.append(el("div", "node-title", "needs rebase"));
        rail.append(row);
    }
    rail.append(el("div", "trunk", payload.stack?.trunk || "main"));
    wrap.append(rail);
    return wrap;
}

async function setInboxStatus(id, status) {
    const item = (board.inbox || []).find((candidate) => candidate.id === id);
    if (!item || item.status === status) return;
    item.status = status;
    renderInbox();
    await fetch("/inbox/status", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, status }),
    }).catch(() => {});
}

async function dismissInbox(id) {
    board.inbox = (board.inbox || []).filter((candidate) => candidate.id !== id);
    expanded.delete(id);
    renderInbox();
    await fetch("/inbox/dismiss", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id }),
    }).catch(() => {});
}

function renderCard(item) {
    const open = expanded.has(item.id);
    const card = el("article", `card kind-${item.kind} tone-${item.tone} is-${item.status}`);
    if (open) card.classList.add("is-open");

    const head = el("button", "card-head");
    head.type = "button";
    head.setAttribute("aria-expanded", String(open));

    const top = el("div", "card-top");
    top.append(el("span", "card-kind", KIND_LABEL[item.kind] || item.kind));
    if (item.status === "unread") top.append(el("span", "card-new", "new"));
    const when = relative(item.receivedAt);
    if (item.source || when) {
        top.append(el("span", "card-meta", [item.source, when].filter(Boolean).join(" · ")));
    }
    head.append(top);
    head.append(el("h3", "card-title", item.title));
    if (item.summary) head.append(el("p", "card-summary", item.summary));
    card.append(head);

    head.addEventListener("click", () => {
        if (expanded.has(item.id)) expanded.delete(item.id);
        else expanded.add(item.id);
        // Opening a card is what counts as reading it.
        if (item.status === "unread") setInboxStatus(item.id, "read");
        else renderInbox();
    });

    if (!open) return card;

    const body = el("div", "card-body");
    if (item.detail) body.append(el("p", "card-detail", item.detail));

    // Assigned further down, but only read once the stack fetch resolves.
    let githubLink = null;

    if (item.kind === "stack") {
        const slot = el("div", "card-stack");
        slot.append(el("p", "empty", "Reading the stack…"));
        body.append(slot);
        // Live, not a snapshot: the stack may have moved since the card landed.
        const query = item.stackBranch ? `?branch=${encodeURIComponent(item.stackBranch)}` : "";
        fetch(`/stack${query}`, { cache: "no-store" })
            .then((response) => response.json())
            .then((payload) => {
                slot.replaceWith(stackRail(payload));
                // Open the top of the stack: it holds the newest layer and
                // links down to the ones beneath it. The bottom PR shows the
                // least and gives no way back up.
                const top = [...stackBranches(payload.stack)]
                    .reverse()
                    .find((node) => node.pr?.url);
                if (githubLink && top) {
                    githubLink.href = top.pr.url;
                    githubLink.textContent = `Open #${top.pr.number} on GitHub`;
                    githubLink.hidden = false;
                }
            })
            .catch((error) => slot.replaceChildren(el("p", "empty", error.message)));
    }

    if (item.actions.length) {
        const row = el("div", "card-actions");
        for (const action of item.actions) {
            const button = el("button", "ghost", action.label);
            button.type = "button";
            button.addEventListener("click", () => ask(action.prompt, { echo: action.label }));
            row.append(button);
        }
        body.append(row);
    }

    const foot = el("div", "card-foot");
    const done = el("button", "link", item.status === "done" ? "Mark as not done" : "Mark done");
    done.type = "button";
    done.addEventListener("click", () =>
        setInboxStatus(item.id, item.status === "done" ? "read" : "done"),
    );
    const dismiss = el("button", "link", "Dismiss");
    dismiss.type = "button";
    dismiss.addEventListener("click", () => dismissInbox(item.id));
    foot.append(done, dismiss);
    if (item.url || item.kind === "stack") {
        githubLink = el("a", "link primary", "Open on GitHub");
        githubLink.href = item.url || "#";
        githubLink.target = "_blank";
        githubLink.rel = "noreferrer";
        // A stack card has no useful link until the rail tells us its top PR.
        if (!item.url) githubLink.hidden = true;
        foot.append(githubLink);
    }
    body.append(foot);

    card.append(body);
    return card;
}

function renderInbox() {
    const host = $("inbox");
    host.replaceChildren();

    const items = [...(board.inbox || [])].sort((a, b) => {
        // Finished work sinks; everything else is newest-first.
        const doneA = a.status === "done" ? 1 : 0;
        const doneB = b.status === "done" ? 1 : 0;
        if (doneA !== doneB) return doneA - doneB;
        return String(b.receivedAt).localeCompare(String(a.receivedAt));
    });

    const block = el("section", "block");
    const head = el("div", "block-head");
    head.append(el("h2", "block-title", "Agent inbox"));
    const unread = items.filter((item) => item.status === "unread").length;
    head.append(el("span", "block-meta", unread ? `${unread} unread` : `${items.length} items`));
    block.append(head);

    if (!items.length) {
        block.append(
            el(
                "p",
                "empty",
                "Nothing here yet. When your agent finishes something - a stack of PRs, an automation run, a draft - it lands here.",
            ),
        );
    }
    host.append(block);

    for (const item of items) host.append(renderCard(item));
}

function syncInboxBadge() {
    const unread = (board.inbox || []).filter((item) => item.status === "unread").length;
    const badge = document.querySelector('[data-count="inbox"]');
    if (!badge) return;
    badge.textContent = String(unread);
    badge.hidden = unread === 0;
}

/* ---------- board wiring ---------- */

async function loadBoard() {
    board = await fetch("/board", { cache: "no-store" })
        .then((response) => response.json())
        .catch(() => board);
    renderWeek();
    renderInbox();
    syncInboxBadge();
}

events.addEventListener("board", (event) => {
    const previous = (board.inbox || []).length;
    board = JSON.parse(event.data);
    renderWeek();
    renderInbox();
    syncInboxBadge();
    // Only pull attention to the tab that actually changed.
    if ((board.inbox || []).length > previous) nudgeTab("inbox");
    else nudgeTab("week");
});

events.addEventListener("focus", (event) => {
    const { tab } = JSON.parse(event.data);
    // Only steal focus while the agent is still speaking; once the person has
    // taken over, a jumping tab is rude.
    if (busy) nudgeTab(tab);
    else showTab(tab);
});

await loadBoard();
