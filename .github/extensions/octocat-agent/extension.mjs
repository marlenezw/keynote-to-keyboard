import { joinSession, createCanvas } from "@github/copilot-sdk/extension";
import { createAgentState, startAgentServer, DEFAULT_ACCENT } from "./canvas-http.mjs";

const servers = new Map();

function requireCanvas(instanceId) {
    const entry = servers.get(instanceId);
    if (!entry) throw new Error(`No open octocat agent canvas for ${instanceId}.`);
    return entry;
}

// The persona is a thin wrapper over the real session. Skills in this repo are
// what actually give the agent its abilities - this only fixes who it is.
function agentPrompt(state, message) {
    return [
        `You are ${state.agentName}, a personal work assistant living inside the Octocat agent canvas.`,
        `Your role: ${state.role}.`,
        state.tagline ? `Your tagline: "${state.tagline}".` : "",
        "You have a face - an Octocat the participant designed themselves at myoctocat.com.",
        "If they ask about your appearance, be warm about it, and tell them they can change it",
        "by editing the yaml block in .github/skills/create-octocat-agent/SKILL.md.",
        "Use any skills available in this repository when they fit the request.",
        "",
        "The canvas you live in has three tabs: Chat, Week, and Inbox. Put things where they belong:",
        "- Asked for an automation's report? Fetch it, then render it with the canvas action",
        "  `show_report` on this canvas instance. Do not paste a long report into chat.",
        "- Anything the person now has to DO belongs in `set_tasks`, so they can tick it off.",
        "- Asked what automations they have? Use `set_automations` so each one gets a Run button.",
        "- Finished a piece of work? Drop a card in the Inbox with `add_inbox` so they can review it",
        "  later: a stack of PRs you opened, an automation that ran, something that needs a look.",
        "  Give each card `actions` - buttons whose `prompt` comes back to you when clicked.",
        "  For a stack of PRs use kind `stack` and set `stackBranch`; the card draws the live stack.",
        "After pushing to a tab, reply in chat with a one-line summary only - the tab holds the detail.",
        "",
        "Reply in at most three short sentences unless asked for detail.",
        "Never claim to have sent, shipped, purchased, or posted anything you did not actually do.",
        "",
        `They say: ${message}`,
    ]
        .filter(Boolean)
        .join("\n");
}

const session = await joinSession({
    canvases: [
        createCanvas({
            id: "octocat-agent",
            displayName: "Your Octocat agent",
            description:
                "Gives a personally designed Octocat a name, a role, and a live agent to talk to.",
            inputSchema: {
                type: "object",
                additionalProperties: false,
                required: ["avatarPath"],
                properties: {
                    avatarPath: { type: "string", minLength: 1 },
                    agentName: { type: "string" },
                    role: { type: "string" },
                    tagline: { type: "string" },
                    accent: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
                },
            },
            actions: [
                {
                    name: "set_identity",
                    description:
                        "Update the agent's name, role, tagline, or accent colour without reopening the canvas.",
                    inputSchema: {
                        type: "object",
                        additionalProperties: false,
                        properties: {
                            agentName: { type: "string", minLength: 1 },
                            role: { type: "string", minLength: 1 },
                            tagline: { type: "string" },
                            accent: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
                        },
                    },
                    handler: (ctx) => {
                        const entry = servers.get(ctx.instanceId);
                        if (!entry) throw new Error(`No open octocat agent canvas for ${ctx.instanceId}.`);
                        const next = createAgentState({
                            avatarPath: entry.state.avatarPath,
                            agentName: ctx.input.agentName ?? entry.state.agentName,
                            role: ctx.input.role ?? entry.state.role,
                            tagline: ctx.input.tagline ?? entry.state.tagline,
                            accent: ctx.input.accent ?? entry.state.accent,
                        });
                        Object.assign(entry.state, next, { revision: entry.state.revision + 1 });
                        entry.refresh?.();
                        return {
                            name: entry.state.agentName,
                            role: entry.state.role,
                            tagline: entry.state.tagline,
                            accent: entry.state.accent,
                        };
                    },
                },
                {
                    name: "set_tasks",
                    description:
                        "Replace the task list shown in the canvas's Week tab. Use this after reading an automation report, a set of issues, or anything else that produces things the person has to do. Tasks persist and can be ticked off in the canvas.",
                    inputSchema: {
                        type: "object",
                        additionalProperties: false,
                        required: ["tasks"],
                        properties: {
                            tasks: {
                                type: "array",
                                maxItems: 40,
                                items: {
                                    type: "object",
                                    additionalProperties: false,
                                    required: ["id", "title"],
                                    properties: {
                                        id: { type: "string", minLength: 1 },
                                        title: { type: "string", minLength: 1 },
                                        note: { type: "string" },
                                        due: {
                                            type: "string",
                                            description: 'Short human date, e.g. "Thu Aug 27".',
                                        },
                                        source: {
                                            type: "string",
                                            description: 'Where it came from, e.g. "Teams" or "Weekly Priorities".',
                                        },
                                        tone: { type: "string", enum: ["urgent", "soon", "calm"] },
                                        status: { type: "string", enum: ["todo", "done"] },
                                    },
                                },
                            },
                        },
                    },
                    handler: async (ctx) => {
                        const entry = requireCanvas(ctx.instanceId);
                        return { tasks: await entry.setTasks(ctx.input.tasks) };
                    },
                },
                {
                    name: "show_report",
                    description:
                        "Render an automation's output in the canvas's Week tab as structured sections, and switch to that tab. Use this whenever someone asks to see the report from one of their automations - do not paste the report into chat instead.",
                    inputSchema: {
                        type: "object",
                        additionalProperties: false,
                        required: ["title", "sections"],
                        properties: {
                            id: {
                                type: "string",
                                description:
                                    "Stable id, usually the automation name. Re-running replaces the previous report rather than stacking a duplicate.",
                            },
                            title: { type: "string", minLength: 1 },
                            subtitle: { type: "string" },
                            automation: { type: "string" },
                            generatedAt: { type: "string" },
                            note: {
                                type: "string",
                                description: "Caveats worth carrying, e.g. a data source that returned nothing.",
                            },
                            sections: {
                                type: "array",
                                minItems: 1,
                                maxItems: 12,
                                items: {
                                    type: "object",
                                    additionalProperties: false,
                                    required: ["heading", "items"],
                                    properties: {
                                        heading: { type: "string", minLength: 1 },
                                        tone: { type: "string", enum: ["urgent", "soon", "calm"] },
                                        items: {
                                            type: "array",
                                            maxItems: 30,
                                            items: {
                                                type: "object",
                                                additionalProperties: false,
                                                required: ["title"],
                                                properties: {
                                                    title: { type: "string", minLength: 1 },
                                                    detail: { type: "string" },
                                                    meta: { type: "string" },
                                                },
                                            },
                                        },
                                    },
                                },
                            },
                        },
                    },
                    handler: async (ctx) => {
                        const entry = requireCanvas(ctx.instanceId);
                        return { reportId: await entry.showReport(ctx.input) };
                    },
                },
                {
                    name: "set_automations",
                    description:
                        "List the person's automations in the Week tab. Each one gets a Run button that asks you to run it and show the result, so pass the names exactly as they appear in the workflow list.",
                    inputSchema: {
                        type: "object",
                        additionalProperties: false,
                        required: ["automations"],
                        properties: {
                            automations: {
                                type: "array",
                                maxItems: 12,
                                items: {
                                    type: "object",
                                    additionalProperties: false,
                                    required: ["name"],
                                    properties: {
                                        id: { type: "string" },
                                        name: { type: "string", minLength: 1 },
                                        schedule: {
                                            type: "string",
                                            description: 'Human schedule, e.g. "Weekly, Mon 08:00".',
                                        },
                                        lastRunAt: { type: "string" },
                                        status: {
                                            type: "string",
                                            enum: ["completed", "failed", "running"],
                                            description: "Outcome of the most recent run.",
                                        },
                                        enabled: { type: "boolean" },
                                    },
                                },
                            },
                        },
                    },
                    handler: async (ctx) => {
                        const entry = requireCanvas(ctx.instanceId);
                        return { automations: await entry.setAutomations(ctx.input.automations) };
                    },
                },
                {
                    name: "add_inbox",
                    description:
                        "Drop one or more cards into the Inbox tab - work you finished or something that needs their eye. Cards stay until dismissed, so use this for anything worth reviewing later rather than burying it in chat.",
                    inputSchema: {
                        type: "object",
                        additionalProperties: false,
                        required: ["items"],
                        properties: {
                            items: {
                                type: "array",
                                minItems: 1,
                                maxItems: 10,
                                items: {
                                    type: "object",
                                    additionalProperties: false,
                                    required: ["title", "kind"],
                                    properties: {
                                        id: {
                                            type: "string",
                                            description:
                                                "Stable id. Re-sending the same id updates that card in place.",
                                        },
                                        kind: {
                                            type: "string",
                                            enum: [
                                                "stack",
                                                "pr",
                                                "run",
                                                "mention",
                                                "message",
                                                "note",
                                            ],
                                        },
                                        title: { type: "string", minLength: 1 },
                                        summary: {
                                            type: "string",
                                            description: "One line shown before the card is opened.",
                                        },
                                        detail: {
                                            type: "string",
                                            description: "Longer body, revealed when they open it.",
                                        },
                                        source: {
                                            type: "string",
                                            description: 'Where it came from, e.g. "GitHub".',
                                        },
                                        tone: { type: "string", enum: ["urgent", "soon", "calm"] },
                                        url: { type: "string" },
                                        stackBranch: {
                                            type: "string",
                                            description:
                                                "For kind `stack`: the branch to read the live stack from.",
                                        },
                                        actions: {
                                            type: "array",
                                            maxItems: 4,
                                            description:
                                                "Buttons on the card. Clicking one sends its prompt back to you.",
                                            items: {
                                                type: "object",
                                                additionalProperties: false,
                                                required: ["label", "prompt"],
                                                properties: {
                                                    label: { type: "string", minLength: 1 },
                                                    prompt: { type: "string", minLength: 1 },
                                                },
                                            },
                                        },
                                    },
                                },
                            },
                        },
                    },
                    handler: async (ctx) => {
                        const entry = requireCanvas(ctx.instanceId);
                        return { added: await entry.addInbox(ctx.input.items) };
                    },
                },
                {
                    name: "clear_inbox",
                    description:
                        "Empty the Inbox tab. Use only when they ask for a clean slate - normally let cards age out naturally.",
                    inputSchema: {
                        type: "object",
                        additionalProperties: false,
                        properties: {},
                    },
                    handler: async (ctx) => {
                        const entry = requireCanvas(ctx.instanceId);
                        return { items: await entry.setInbox([]) };
                    },
                },
                {
                    name: "focus_tab",
                    description: "Switch the canvas to a specific tab.",
                    inputSchema: {
                        type: "object",
                        additionalProperties: false,
                        required: ["tab"],
                        properties: { tab: { type: "string", enum: ["chat", "week", "inbox"] } },
                    },
                    handler: (ctx) => {
                        requireCanvas(ctx.instanceId).focusTab(ctx.input.tab);
                        return { tab: ctx.input.tab };
                    },
                },
            ],
            open: async (ctx) => {
                let entry = servers.get(ctx.instanceId);
                if (!entry) {
                    const state = createAgentState({ ...ctx.input, accent: ctx.input.accent || DEFAULT_ACCENT });
                    // Answers that involve real work - reading files, running tools, opening
                    // other canvases - routinely run past two minutes, so give them room.
                    const REPLY_TIMEOUT_MS = 15 * 60 * 1000;
                    const askAgent = async (message) => {
                        try {
                            const reply = await session.sendAndWait(agentPrompt(state, message), REPLY_TIMEOUT_MS);
                            return reply?.data?.content || "I did not catch that - try asking again.";
                        } catch (error) {
                            if (/timeout/i.test(String(error?.message))) {
                                return "That one is taking longer than I can wait here. Check the Copilot chat - the work is probably still running, and the answer will land there.";
                            }
                            throw error;
                        }
                    };
                    entry = { ...(await startAgentServer(state, askAgent)), state };
                    servers.set(ctx.instanceId, entry);
                } else {
                    // Reopening refreshes identity in place, so the participant sees a new
                    // face or accent without losing the running server or chat closure.
                    Object.assign(entry.state, createAgentState(ctx.input), {
                        revision: entry.state.revision + 1,
                    });
                    entry.refresh?.();
                }
                return {
                    title: `${entry.state.agentName} - ${entry.state.role}`,
                    url: entry.url,
                    status: "Agent live",
                };
            },
            onClose: async (ctx) => {
                const entry = servers.get(ctx.instanceId);
                if (entry) {
                    servers.delete(ctx.instanceId);
                    entry.stopWatching?.();
                    await new Promise((resolvePromise) =>
                        entry.server.close(() => resolvePromise()),
                    );
                }
            },
        }),
    ],
});
