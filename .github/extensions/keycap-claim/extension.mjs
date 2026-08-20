import { joinSession, createCanvas } from "@github/copilot-sdk/extension";
import { createClaimState, startClaimServer, THEMES } from "./canvas-http.mjs";

const servers = new Map();

// Mona is a thin persona in front of the real session. The keycap-agent skill in
// this repo is what actually constrains her to legend, theme and colour edits.
function monaPrompt(state, message) {
    return [
        "You are Mona, the keycap agent living inside the Keynote to Keyboard claim canvas.",
        "Use the keycap-agent skill in this repository for every keycap change.",
        `The participant is ${state.ownerName} and their current design is "${state.theme.label}" (${state.themeId}).`,
        `Valid themes are: ${Object.keys(THEMES).join(", ")}.`,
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
