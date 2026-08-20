#!/usr/bin/env node

import { randomBytes } from "node:crypto";
import { constants } from "node:fs";
import { access, mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import * as z from "zod/v4";

const STORE_DIR = dirname(fileURLToPath(import.meta.url));
const LEDGER_PATH = join(STORE_DIR, "orders.json");
const VALID_THEMES = ["debug-duck", "ripple", "midnight"];
let ledgerWriteQueue = Promise.resolve();

const orderResultSchema = {
    orderId: z.string(),
    claimCode: z.string(),
    status: z.string(),
    placedAt: z.string(),
};

const fullOrderSchema = {
    ...orderResultSchema,
    ownerName: z.string(),
    themeId: z.enum(VALID_THEMES),
    stlPath: z.string(),
    stlBytes: z.number().int().nonnegative(),
};

async function readLedger() {
    try {
        const parsed = JSON.parse(await readFile(LEDGER_PATH, "utf8"));
        if (!Array.isArray(parsed)) {
            throw new Error(`${LEDGER_PATH} must contain a JSON array.`);
        }
        return parsed;
    } catch (error) {
        if (error.code === "ENOENT") return [];
        throw error;
    }
}

function appendOrder(createRecord) {
    const operation = ledgerWriteQueue.then(async () => {
        const orders = await readLedger();
        const record = createRecord(orders);
        orders.push(record);
        await mkdir(STORE_DIR, { recursive: true });
        const temporaryPath = `${LEDGER_PATH}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
        try {
            await writeFile(temporaryPath, `${JSON.stringify(orders, null, 2)}\n`, "utf8");
            await rename(temporaryPath, LEDGER_PATH);
        } catch (error) {
            await rm(temporaryPath, { force: true });
            throw error;
        }
        return record;
    });
    ledgerWriteQueue = operation.catch(() => undefined);
    return operation;
}

function validateTheme(themeId) {
    if (!VALID_THEMES.includes(themeId)) {
        throw new Error(
            `Unknown theme "${themeId}". Choose exactly one of: ${VALID_THEMES.join(", ")}.`,
        );
    }
}

async function inspectStl(stlPath) {
    const absolutePath = isAbsolute(stlPath) ? stlPath : resolve(process.cwd(), stlPath);
    try {
        await access(absolutePath, constants.R_OK);
        const details = await stat(absolutePath);
        if (!details.isFile()) throw new Error("path is not a file");
        return { absolutePath, bytes: details.size };
    } catch (error) {
        throw new Error(`STL is not a readable file: ${absolutePath} (${error.message}).`);
    }
}

function createClaimCode(existingCodes) {
    for (let attempt = 0; attempt < 100; attempt += 1) {
        const hex = randomBytes(3).toString("hex").toUpperCase();
        const code = `KC-${hex.slice(0, 4)}-${hex.slice(4)}`;
        if (!existingCodes.has(code)) return code;
    }
    throw new Error("Could not allocate a unique claim code.");
}

function asToolResult(value) {
    return {
        content: [{ type: "text", text: JSON.stringify(value, null, 2) }],
        structuredContent: value,
    };
}

function asToolError(error) {
    return {
        content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }],
        isError: true,
    };
}

const server = new McpServer({
    name: "keycap-store",
    version: "1.0.0",
});

server.registerTool(
    "place_order",
    {
        description:
            "Record a local demo keycap claim. No payment, network request, vendor, or fulfillment occurs.",
        inputSchema: {
            ownerName: z.string().min(1),
            themeId: z.string().min(1),
            stlPath: z.string().min(1),
        },
        outputSchema: orderResultSchema,
    },
    async ({ ownerName, themeId, stlPath }) => {
        try {
            const normalizedOwnerName = ownerName.trim();
            if (!normalizedOwnerName) throw new Error("ownerName must not be blank.");
            validateTheme(themeId);
            const { absolutePath, bytes } = await inspectStl(stlPath);
            const record = await appendOrder((orders) => ({
                orderId: `KCD-${Date.now().toString(36).toUpperCase()}-${randomBytes(2)
                    .toString("hex")
                    .toUpperCase()}`,
                claimCode: createClaimCode(new Set(orders.map((order) => order.claimCode))),
                status: "demo-confirmed",
                placedAt: new Date().toISOString(),
                ownerName: normalizedOwnerName,
                themeId,
                stlPath: absolutePath,
                stlBytes: bytes,
            }));
            return asToolResult({
                orderId: record.orderId,
                claimCode: record.claimCode,
                status: record.status,
                placedAt: record.placedAt,
            });
        } catch (error) {
            return asToolError(error);
        }
    },
);

server.registerTool(
    "get_order",
    {
        description: "Read a previously recorded local demo keycap claim.",
        inputSchema: {
            orderId: z.string().min(1),
        },
        outputSchema: fullOrderSchema,
    },
    async ({ orderId }) => {
        try {
            const record = (await readLedger()).find((order) => order.orderId === orderId);
            if (!record) throw new Error(`No demo keycap order found for "${orderId}".`);
            return asToolResult(record);
        } catch (error) {
            return asToolError(error);
        }
    },
);

const transport = new StdioServerTransport();
await server.connect(transport);
