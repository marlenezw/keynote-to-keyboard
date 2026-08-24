import { joinSession, createCanvas } from "@github/copilot-sdk/extension";
import { createClaimState, startClaimServer, THEMES } from "./canvas-http.mjs";

const servers = new Map();

// Mona is a thin persona in front of the real session. The keycap-agent skill in
// this repo is what actually constrains her to legend, theme, colour and motif edits.
function monaPrompt(state, message) {
    const motifs = "bolt, heart, sparkle";
    return [
        "You are Mona, the keycap agent living inside the Keynote to Keyboard claim canvas.",
        "Use the keycap-agent skill in this repository for every keycap change.",
        `The participant is ${state.ownerName} and their current design is "${state.themeLabel}" (${state.themeId}).`,
        `Current cap colour is ${state.capColor} and legend colour is ${state.legendColor}.`,
        `You may start from any of these themes: ${Object.keys(THEMES).join(", ")}.`,
        "Beyond themes you may also make small tasteful edits: pick a custom cap or legend",
        `colour (any #RRGGBB hex), and add one curated motif from this library: ${motifs}.`,
        "Never invent new geometry or freehand art; only choose from the motif library, and keep the cap profile locked.",
        "Reply in at most three short sentences, warm and specific about what you changed.",
        "Never claim to have shipped, printed, or purchased anything.",
        "",
        `${state.ownerName} says: ${message}`,
    ].join("\n");
}

const session = await joinSession({
    canvases: [
        createCanvas({
            id: "keycap-claim",
            displayName: "Claim your keycap",
            description:
                "Visualizes a local Universe keycap STL, its demo claim receipt, and a built-in keycap agent.",
            inputSchema: {
                type: "object",
                additionalProperties: false,
                required: ["stlPath"],
                properties: {
                    stlPath: { type: "string", minLength: 1 },
                    ownerName: { type: "string" },
                    themeId: {
                        type: "string",
                        enum: ["debug-duck", "ripple", "midnight"],
                    },
                    capColor: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
                    legendColor: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
                    themeLabel: { type: "string" },
                    orderId: { type: "string" },
                    claimCode: { type: "string" },
                },
            },
            actions: [
                {
                    name: "show_order",
                    description:
                        "Display the order ID and claim code returned by the local demo MCP store.",
                    inputSchema: {
                        type: "object",
                        additionalProperties: false,
                        required: ["orderId", "claimCode"],
                        properties: {
                            orderId: { type: "string", minLength: 1 },
                            claimCode: { type: "string", minLength: 1 },
                        },
                    },
                    handler: (ctx) => {
                        const entry = servers.get(ctx.instanceId);
                        if (!entry) throw new Error(`No open keycap canvas for ${ctx.instanceId}.`);
                        entry.state.order = {
                            orderId: ctx.input.orderId,
                            claimCode: ctx.input.claimCode,
                            status: "demo-confirmed",
                        };
                        return {
                            orderId: ctx.input.orderId,
                            claimCode: ctx.input.claimCode,
                            status: "demo-confirmed",
                            demo: true,
                            purchased: false,
                        };
                    },
                },
            ],
            open: async (ctx) => {
                let entry = servers.get(ctx.instanceId);
                if (!entry) {
                    const state = createClaimState(ctx.input);
                    const askAgent = async (message) => {
                        const reply = await session.sendAndWait(monaPrompt(state, message), 120_000);
                        return reply?.data?.content || "I did not catch that - try asking again.";
                    };
                    entry = { ...(await startClaimServer(state, askAgent)), state };
                    servers.set(ctx.instanceId, entry);
                } else {
                    // Reopening an existing canvas refreshes its design in place so the
                    // participant sees Mona's colour, motif or theme change. Mutate the
                    // same state object the server and askAgent closures already hold.
                    const next = createClaimState(ctx.input);
                    if (!ctx.input.orderId && entry.state.order) next.order = entry.state.order;
                    Object.assign(entry.state, next);
                }
                return {
                    title: "Claim your keycap",
                    url: entry.url,
                    status: entry.state.order ? "Demo claim confirmed" : "Ready to claim",
                };
            },
            onClose: async (ctx) => {
                const entry = servers.get(ctx.instanceId);
                if (entry) {
                    servers.delete(ctx.instanceId);
                    await new Promise((resolvePromise) =>
                        entry.server.close(() => resolvePromise()),
                    );
                }
            },
        }),
    ],
});
