import { joinSession, createCanvas } from "@github/copilot-sdk/extension";
import { createProgramState, startProgramServer } from "./server.mjs";

const servers = new Map();

function requireCanvas(instanceId) {
    const entry = servers.get(instanceId);
    if (!entry) throw new Error(`No open program canvas for ${instanceId}.`);
    return entry;
}

function findSection(entry, id) {
    const section = entry.state.sections.find((candidate) => candidate.id === id);
    if (!section) throw new Error(`No section ${id}. Sections are 1, 2 and 3.`);
    return section;
}

function totals(section) {
    return section.blocks.reduce((sum, block) => sum + (Number(block.minutes) || 0), 0);
}

const blockShape = {
    title: { type: "string", minLength: 1 },
    minutes: { type: "number", minimum: 0, maximum: 60 },
    presenter: { type: "string" },
    note: { type: "string" },
    kind: {
        type: "string",
        enum: ["demo", "talk", "live", "explain", "handoff"],
        description: "demo = something runs on screen, talk = slides or narrative, live = unscripted, explain = short teaching beat, handoff = a seam between sections.",
    },
    moment: {
        type: "string",
        description: "Slug of a reference moment to attach, e.g. \"stacked-prs\". See get_program for the list.",
    },
};

const session = await joinSession({
    canvases: [
        createCanvas({
            id: "universe-program",
            displayName: "Virtual Universe program",
            description:
                "A run-of-show planner for GitHub Virtual Universe: three 20-minute sections, each with editable timings and reference moments from the Build livestreams.",
            inputSchema: {
                type: "object",
                additionalProperties: false,
                properties: {
                    section: {
                        type: "number",
                        enum: [1, 2, 3],
                        description: "Which section to open on. Defaults to 1.",
                    },
                },
            },
            actions: [
                {
                    name: "get_program",
                    description:
                        "Read the current run of show: every section, its blocks with timings, and the reference moments available to attach. Call this before editing so you know the block ids and how much of each 20-minute budget is spent.",
                    inputSchema: { type: "object", additionalProperties: false, properties: {} },
                    handler: (ctx) => {
                        const entry = requireCanvas(ctx.instanceId);
                        return {
                            budget: entry.state.budget,
                            sections: entry.state.sections.map((section) => ({
                                id: section.id,
                                name: section.name,
                                spent: totals(section),
                                notes: section.notes,
                                blocks: section.blocks,
                            })),
                            moments: entry.state.moments.map((moment) => ({
                                slug: moment.slug,
                                section: moment.section,
                                label: moment.label,
                                why: moment.why,
                            })),
                        };
                    },
                },
                {
                    name: "add_block",
                    description:
                        "Add a segment to a section's run of show. Use this when the person asks for a new beat, or when you are proposing an idea they can keep or delete.",
                    inputSchema: {
                        type: "object",
                        additionalProperties: false,
                        required: ["section", "title", "minutes"],
                        properties: {
                            section: { type: "number", enum: [1, 2, 3] },
                            position: {
                                type: "number",
                                minimum: 0,
                                description: "Zero-based index to insert at. Appends when omitted.",
                            },
                            ...blockShape,
                        },
                    },
                    handler: async (ctx) => {
                        const entry = requireCanvas(ctx.instanceId);
                        const section = findSection(entry, ctx.input.section);
                        const block = {
                            id: `s${section.id}-${Math.random().toString(36).slice(2, 8)}`,
                            title: ctx.input.title,
                            minutes: ctx.input.minutes,
                            presenter: ctx.input.presenter ?? "",
                            note: ctx.input.note ?? "",
                            kind: ctx.input.kind ?? "demo",
                            ...(ctx.input.moment ? { moment: ctx.input.moment } : {}),
                        };
                        const at = Number.isInteger(ctx.input.position)
                            ? Math.min(ctx.input.position, section.blocks.length)
                            : section.blocks.length;
                        section.blocks.splice(at, 0, block);
                        await entry.setSections(entry.state.sections);
                        return { id: block.id, spent: totals(section), budget: entry.state.budget };
                    },
                },
                {
                    name: "update_block",
                    description:
                        "Change an existing segment - its title, length, presenter, note, kind or attached moment. Only the fields you pass are changed.",
                    inputSchema: {
                        type: "object",
                        additionalProperties: false,
                        required: ["section", "id"],
                        properties: {
                            section: { type: "number", enum: [1, 2, 3] },
                            id: { type: "string", minLength: 1 },
                            ...blockShape,
                        },
                    },
                    handler: async (ctx) => {
                        const entry = requireCanvas(ctx.instanceId);
                        const section = findSection(entry, ctx.input.section);
                        const block = section.blocks.find((candidate) => candidate.id === ctx.input.id);
                        if (!block) throw new Error(`No block ${ctx.input.id} in section ${section.id}.`);
                        for (const key of ["title", "minutes", "presenter", "note", "kind", "moment"]) {
                            if (ctx.input[key] !== undefined) block[key] = ctx.input[key];
                        }
                        await entry.setSections(entry.state.sections);
                        return { id: block.id, spent: totals(section), budget: entry.state.budget };
                    },
                },
                {
                    name: "remove_block",
                    description: "Delete a segment from a section.",
                    inputSchema: {
                        type: "object",
                        additionalProperties: false,
                        required: ["section", "id"],
                        properties: {
                            section: { type: "number", enum: [1, 2, 3] },
                            id: { type: "string", minLength: 1 },
                        },
                    },
                    handler: async (ctx) => {
                        const entry = requireCanvas(ctx.instanceId);
                        const section = findSection(entry, ctx.input.section);
                        const at = section.blocks.findIndex((candidate) => candidate.id === ctx.input.id);
                        if (at === -1) throw new Error(`No block ${ctx.input.id} in section ${section.id}.`);
                        section.blocks.splice(at, 1);
                        await entry.setSections(entry.state.sections);
                        return { removed: ctx.input.id, spent: totals(section) };
                    },
                },
                {
                    name: "move_block",
                    description:
                        "Reorder a segment within its section. Order matters a lot in a run of show - the strongest demo usually belongs about a third of the way in.",
                    inputSchema: {
                        type: "object",
                        additionalProperties: false,
                        required: ["section", "id", "position"],
                        properties: {
                            section: { type: "number", enum: [1, 2, 3] },
                            id: { type: "string", minLength: 1 },
                            position: { type: "number", minimum: 0 },
                        },
                    },
                    handler: async (ctx) => {
                        const entry = requireCanvas(ctx.instanceId);
                        const section = findSection(entry, ctx.input.section);
                        const from = section.blocks.findIndex((candidate) => candidate.id === ctx.input.id);
                        if (from === -1) throw new Error(`No block ${ctx.input.id} in section ${section.id}.`);
                        const [block] = section.blocks.splice(from, 1);
                        section.blocks.splice(Math.min(ctx.input.position, section.blocks.length), 0, block);
                        await entry.setSections(entry.state.sections);
                        return { id: block.id, order: section.blocks.map((candidate) => candidate.id) };
                    },
                },
                {
                    name: "set_section_notes",
                    description:
                        "Replace the standing note shown at the foot of a section - the reminder about what to cut, what to protect, what to watch for.",
                    inputSchema: {
                        type: "object",
                        additionalProperties: false,
                        required: ["section", "notes"],
                        properties: {
                            section: { type: "number", enum: [1, 2, 3] },
                            notes: { type: "string" },
                        },
                    },
                    handler: async (ctx) => {
                        const entry = requireCanvas(ctx.instanceId);
                        findSection(entry, ctx.input.section).notes = ctx.input.notes;
                        await entry.setSections(entry.state.sections);
                        return { section: ctx.input.section };
                    },
                },
                {
                    name: "focus_section",
                    description: "Switch the canvas to one of the three sections.",
                    inputSchema: {
                        type: "object",
                        additionalProperties: false,
                        required: ["section"],
                        properties: { section: { type: "number", enum: [1, 2, 3] } },
                    },
                    handler: (ctx) => {
                        requireCanvas(ctx.instanceId).focusSection(ctx.input.section);
                        return { section: ctx.input.section };
                    },
                },
            ],
            open: async (ctx) => {
                let entry = servers.get(ctx.instanceId);
                if (!entry) {
                    const state = createProgramState();
                    const started = await startProgramServer(state);
                    entry = {
                        ...started,
                        state,
                        focusSection: (section) => {
                            state.focus = section;
                            started.refresh();
                        },
                    };
                    servers.set(ctx.instanceId, entry);
                }
                if (ctx.input?.section) entry.focusSection(ctx.input.section);
                return {
                    title: "GitHub Virtual Universe - run of show",
                    url: entry.url + (ctx.input?.section ? `?section=${ctx.input.section}` : ""),
                    status: "Editable outline",
                };
            },
            onClose: async (ctx) => {
                const entry = servers.get(ctx.instanceId);
                if (entry) {
                    servers.delete(ctx.instanceId);
                    entry.stop?.();
                    await new Promise((resolvePromise) => entry.server.close(() => resolvePromise()));
                }
            },
        }),
    ],
});
