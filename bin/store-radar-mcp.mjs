#!/usr/bin/env node
/**
 * store-radar-mcp v2.0 — Zero-dependency Dual-Store (iOS App Store + Google Play) MCP Server + CLI
 *
 * Modes:
 *   1. MCP Server over stdio (default when invoked with no args or `serve`):
 *      Supports newline-delimited JSON-RPC 2.0 (MCP standard) AND Content-Length framed messages.
 *      Includes 2026 MCP Tool Annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`).
 *   2. Direct CLI:
 *      store-radar-mcp probe --country us --platform both --keywords "teleprompter" [--offline] [--json]
 *      store-radar-mcp compare --country us --platform both --keywords "habit tracker,daily routine" [--license OPC1...]
 *      store-radar-mcp battlecard --country cn --platform both --keywords "提词器" [--license OPC1...]
 *      store-radar-mcp activate <OPC1_TOKEN>
 *      store-radar-mcp status
 */

import { probeKeyword, compareMatrix, generateBattlecard } from "../src/radar.mjs";
import {
  buildProbeTeaser,
  buildMatrixTeaser,
  buildBattlecardTeaser,
  DEFAULT_CHECKOUT_URL,
} from "../src/teaser.mjs";
import { activateLicense, getLicenseStatus, PRODUCT_SLUG } from "../src/license.mjs";
import { verifyProEntitlement } from "../src/license-web.mjs";

const SERVER_NAME = "store-radar-mcp";
const SERVER_VERSION = "2.2.0";
const DEFAULT_PROTOCOL_VERSION = "2024-11-05";

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
};

const LICENSE_KEY_DESC =
  "Optional OPC1. or Creem Pro license key. Omit for Free Teaser; pass key, set STORE_RADAR_LICENSE_KEY, or run `store-radar-mcp activate <KEY>` to unlock full IAP tiers, verbatim quotes & ASO hooks.";

export const MCP_TOOLS = [
  {
    name: "probe_keyword",
    description:
      "[FREE TEASER / PRO] Query live Apple App Store and/or Google Play Store for a keyword. Free Teaser returns Top 3 competitor summaries + 1 complaint snippet; Pro unlocks full IAP tiers & all 1-3★ reviews.",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: "object",
      properties: {
        keyword: { type: "string", description: "Search keyword, e.g. 'teleprompter' or '提词器'" },
        country: { type: "string", description: "2-letter storefront code (e.g. 'us', 'cn', 'jp', 'gb')", default: "us" },
        platform: {
          type: "string",
          enum: ["ios", "android", "both"],
          description: "Target store: 'ios' (Apple App Store), 'android' (Google Play), or 'both' (cross-platform)",
          default: "ios",
        },
        limit: { type: "number", description: "Max competitors per store (1-10)", default: 5 },
        include_iap: { type: "boolean", description: "Extract live Apple In-App Purchase price tiers", default: true },
        license_key: { type: "string", description: LICENSE_KEY_DESC },
        use_fixture: { type: "boolean", description: "Use deterministic offline fixture dataset", default: false },
      },
      required: ["keyword"],
    },
  },
  {
    name: "compare_matrix",
    description:
      "[FREE TEASER / PRO] Multi-keyword deduplicated dual-store (iOS + Google Play) competitor pricing/IAP matrix + bilingual 1-3★ pain clustering. Free Teaser exposes Top 2 competitors & #1 pain cluster; Pro ($7 3-Day Trial / $39 Lifetime 50% OFF / $129 Agency) unlocks full data.",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: "object",
      properties: {
        keywords: {
          type: "array",
          items: { type: "string" },
          description: "List of related niche keywords to cross-compare and deduplicate",
        },
        country: { type: "string", description: "2-letter storefront code", default: "us" },
        platform: {
          type: "string",
          enum: ["ios", "android", "both"],
          description: "Target store: 'both' (iOS + Google Play), 'ios', or 'android'",
          default: "ios",
        },
        limit_per_keyword: { type: "number", description: "Competitors per keyword per store (1-10)", default: 5 },
        include_iap: { type: "boolean", description: "Extract live Apple In-App Purchase price tiers", default: true },
        license_key: { type: "string", description: LICENSE_KEY_DESC },
        use_fixture: { type: "boolean", description: "Use deterministic offline fixture dataset", default: false },
      },
      required: ["keywords"],
    },
  },
  {
    name: "generate_battlecard",
    description:
      "[FREE TEASER / PRO] Generate a Dual-Store (iOS + Google Play) Commercial Battlecard. Free Teaser reveals Opportunity Score (0-100), Top 2 competitors & #1 cluster; Pro ($7 3-Day Trial / $39 Lifetime 50% OFF / $129 Agency) unlocks exact IAP tiers, verbatim quotes, PPP pricing & ASO hooks.",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: "object",
      properties: {
        keywords: {
          type: "array",
          items: { type: "string" },
          description: "Seed keywords for the target App Store / Google Play niche",
        },
        country: { type: "string", description: "2-letter storefront code", default: "us" },
        platform: {
          type: "string",
          enum: ["ios", "android", "both"],
          description: "Target store: 'both' (iOS + Google Play), 'ios', or 'android'",
          default: "ios",
        },
        include_iap: { type: "boolean", description: "Extract live Apple In-App Purchase price tiers", default: true },
        license_key: { type: "string", description: LICENSE_KEY_DESC },
        use_fixture: { type: "boolean", description: "Use deterministic offline fixture dataset", default: false },
      },
      required: ["keywords"],
    },
  },
];

async function resolveProStatus(inlineToken) {
  const local = getLicenseStatus({
    expectedProduct: PRODUCT_SLUG,
    inlineToken,
    pubSpkiBase64: process.env.STORE_RADAR_PUBLIC_KEY_SPKI || undefined,
    licensePath: process.env.STORE_RADAR_LICENSE_PATH || undefined,
  });
  if (local.active) return local;

  const candidate = inlineToken || process.env.STORE_RADAR_LICENSE_KEY || "";
  if (candidate && !candidate.startsWith("OPC1.") && process.env.CREEM_API_KEY) {
    return verifyProEntitlement(candidate, {
      creemApiKey: process.env.CREEM_API_KEY,
      creemBaseUrl: process.env.CREEM_API_BASE_URL,
    });
  }
  return local;
}

export async function handleJsonRpcMessage(msg) {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") {
    return {
      jsonrpc: "2.0",
      id: msg?.id ?? null,
      error: { code: -32600, message: "Invalid JSON-RPC 2.0 request" },
    };
  }

  if (!("id" in msg)) {
    return null;
  }

  const { id, method, params = {} } = msg;

  try {
    if (method === "initialize") {
      const clientVersion = params?.protocolVersion || DEFAULT_PROTOCOL_VERSION;
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: clientVersion,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: {
            name: SERVER_NAME,
            version: SERVER_VERSION,
          },
        },
      };
    }

    if (method === "ping") {
      return { jsonrpc: "2.0", id, result: {} };
    }

    if (method === "tools/list") {
      return {
        jsonrpc: "2.0",
        id,
        result: { tools: MCP_TOOLS },
      };
    }

    if (method === "tools/call") {
      const toolName = params?.name;
      const args = params?.arguments || {};
      const ent = await resolveProStatus(args.license_key);

      if (toolName === "probe_keyword" || toolName === "probe_dual_store") {
        const res = await probeKeyword({
          keyword: args.keyword,
          country: args.country || "us",
          platform: args.platform || "ios",
          limit: args.limit || 5,
          includeIap: args.include_iap !== false,
          use_fixture: Boolean(args.use_fixture),
        });
        const payload = ent.active
          ? { ...res, tier: "pro", plan: ent.payload?.plan || "pro" }
          : buildProbeTeaser(res, DEFAULT_CHECKOUT_URL);
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
            isError: false,
          },
        };
      }

      if (toolName === "compare_matrix" || toolName === "compare_dual_store_matrix" || toolName === "generate_battlecard" || toolName === "generate_commercial_battlecard") {
        if (toolName === "compare_matrix" || toolName === "compare_dual_store_matrix") {
          const matrix = await compareMatrix({
            keywords: args.keywords,
            country: args.country || "us",
            platform: args.platform || "ios",
            limitPerKeyword: args.limit_per_keyword || 5,
            includeIap: args.include_iap !== false,
            use_fixture: Boolean(args.use_fixture),
          });
          const payload = ent.active
            ? { ...matrix, tier: "pro", plan: ent.payload?.plan || "pro" }
            : buildMatrixTeaser(matrix, DEFAULT_CHECKOUT_URL);
          return {
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
              isError: false,
            },
          };
        }

        const card = await generateBattlecard({
          keywords: args.keywords,
          country: args.country || "us",
          platform: args.platform || "ios",
          includeIap: args.include_iap !== false,
          use_fixture: Boolean(args.use_fixture),
        });
        if (ent.active) {
          return {
            jsonrpc: "2.0",
            id,
            result: {
              content: [
                { type: "text", text: card.markdown },
                {
                  type: "text",
                  text: JSON.stringify({ ...card.agentSummary, tier: "pro", plan: ent.payload?.plan || "pro" }, null, 2),
                },
              ],
              isError: false,
            },
          };
        }
        const teaser = buildBattlecardTeaser(card, DEFAULT_CHECKOUT_URL);
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              { type: "text", text: teaser.markdown },
              {
                type: "text",
                text: JSON.stringify(teaser.agentSummary, null, 2),
              },
            ],
            isError: false,
          },
        };
      }

      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Unknown tool: ${toolName}` },
      };
    }

    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    };
  } catch (err) {
    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32000, message: err.message || String(err) },
    };
  }
}

function startMcpStdioServer() {
  let buffer = Buffer.alloc(0);

  const sendResponse = (obj, useContentLength) => {
    if (!obj) return;
    const json = JSON.stringify(obj);
    if (useContentLength) {
      const byteLen = Buffer.byteLength(json, "utf8");
      process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${json}`);
    } else {
      process.stdout.write(`${json}\n`);
    }
  };

  const processBuffer = async () => {
    while (buffer.length > 0) {
      const preview = buffer.subarray(0, Math.min(buffer.length, 64)).toString("utf8");

      if (/^Content-Length:/i.test(preview)) {
        const headerEnd = buffer.indexOf("\r\n\r\n");
        if (headerEnd === -1) return;
        const headerStr = buffer.subarray(0, headerEnd).toString("utf8");
        const match = headerStr.match(/Content-Length:\s*(\d+)/i);
        if (!match) {
          buffer = buffer.subarray(headerEnd + 4);
          continue;
        }
        const bodyLen = Number(match[1]);
        const totalLen = headerEnd + 4 + bodyLen;
        if (buffer.length < totalLen) return;

        const bodyStr = buffer.subarray(headerEnd + 4, totalLen).toString("utf8");
        buffer = buffer.subarray(totalLen);
        try {
          const msg = JSON.parse(bodyStr);
          const reply = await handleJsonRpcMessage(msg);
          sendResponse(reply, true);
        } catch {
          sendResponse(
            { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } },
            true,
          );
        }
        continue;
      }

      const nlIdx = buffer.indexOf("\n");
      if (nlIdx === -1) return;
      const line = buffer.subarray(0, nlIdx).toString("utf8").trim();
      buffer = buffer.subarray(nlIdx + 1);
      if (!line) continue;

      try {
        const msg = JSON.parse(line);
        const reply = await handleJsonRpcMessage(msg);
        sendResponse(reply, false);
      } catch {
        sendResponse(
          { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } },
          false,
        );
      }
    }
  };

  let queue = Promise.resolve();
  process.stdin.on("data", (chunk) => {
    buffer = Buffer.concat([buffer, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)]);
    queue = queue.then(processBuffer).catch(() => {});
  });
}

function parseCliFlags(argv) {
  const flags = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      if (eq !== -1) {
        flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      } else {
        const key = arg.slice(2);
        const next = argv[i + 1];
        if (next && !next.startsWith("-")) {
          flags[key] = next;
          i += 1;
        } else {
          flags[key] = true;
        }
      }
    } else if (arg === "-h") {
      flags.help = true;
    } else if (arg === "-v") {
      flags.version = true;
    } else {
      flags._.push(arg);
    }
  }
  return flags;
}

function printHelp() {
  console.log(`store-radar-mcp v${SERVER_VERSION}
Dual-Store (iOS App Store + Google Play) Competitor Pricing, IAP & 1-3★ Pain-Point MCP Server + CLI

Usage:
  store-radar-mcp                                                        Start MCP Server over stdio
  store-radar-mcp probe --country us --platform both --keywords "habit" [--offline] [--json]
  store-radar-mcp compare --country us --platform both --keywords "habit,routine" [--license <KEY>]
  store-radar-mcp battlecard --country cn --platform both --keywords "提词器" [--license <KEY>]
  store-radar-mcp activate <OPC1.<payload>.<sig>>                        Verify & save offline Pro license
  store-radar-mcp status                                                 Show local Pro license status
`);
}

async function runCli(argv) {
  const flags = parseCliFlags(argv);
  const sub = flags._[0];

  if (flags.version) {
    console.log(SERVER_VERSION);
    return;
  }
  if (flags.help) {
    printHelp();
    return;
  }

  if (!sub || sub === "serve" || flags.stdio) {
    startMcpStdioServer();
    return;
  }

  if (sub === "activate") {
    const token = flags._[1] || flags.license || flags.key;
    if (!token) {
      console.error("Error: Missing OPC1. token. Usage: store-radar-mcp activate <OPC1...>");
      process.exitCode = 1;
      return;
    }
    const res = activateLicense(String(token));
    if (!res.ok) {
      console.error(`License verification failed: ${res.reason}`);
      process.exitCode = 1;
      return;
    }
    console.log(`✅ Activated store-radar-mcp Pro (${res.payload.p}) -> ${res.licensePath}`);
    return;
  }

  if (sub === "status") {
    const status = getLicenseStatus();
    console.log(JSON.stringify(status, null, 2));
    return;
  }

  const country = String(flags.country || "us").toLowerCase();
  const platform = String(flags.platform || "ios").toLowerCase();
  const rawKw = String(flags.keywords || flags.keyword || flags._[1] || "").trim();
  const offline = Boolean(flags.offline);
  const includeIap = !flags["no-iap"];

  const ent = await resolveProStatus(flags.license || flags.key);

  if (sub === "probe") {
    if (!rawKw) {
      console.error("Error: --keywords is required for `probe`.");
      process.exitCode = 1;
      return;
    }
    const kwList = rawKw.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
    const results = [];
    for (const kw of kwList) {
      const raw = await probeKeyword({
        keyword: kw,
        country,
        platform,
        limit: Number(flags.limit || 5),
        includeIap,
        offline,
        fallbackToFixture: Boolean(flags["fallback-fixture"]),
      });
      results.push(
        ent.active
          ? { ...raw, tier: "pro", plan: ent.payload?.plan || "pro" }
          : buildProbeTeaser(raw, DEFAULT_CHECKOUT_URL),
      );
    }
    if (flags.json) {
      console.log(JSON.stringify(results.length === 1 ? results[0] : results, null, 2));
      return;
    }
    for (const r of results) {
      console.log(`\n📡 Probe [${r.country.toUpperCase()} · ${r.platform}] "${r.keyword}" (${r.competitorCount} shown${r.totalDiscovered ? `/${r.totalDiscovered} found` : ""}, ${r.tier})`);
      for (const app of r.competitors) {
        const iap = app.iapRange ? ` | IAP: ${app.iapRange}` : "";
        console.log(
          `  • [${app.platform.toUpperCase()}] ${app.name} | ${app.formattedPrice}${iap} | ${app.rating}★ (${app.ratingCount}) | Vulnerability: ${app.vulnerabilityScore}/100`,
        );
        if (Array.isArray(app.negativeReviews)) {
          for (const rev of app.negativeReviews.slice(0, 2)) {
            console.log(`      [${rev.rating}★] ${rev.title ? `${rev.title}: ` : ""}${rev.content.slice(0, 95)}`);
          }
        } else if (app.sampleNegativeExcerpt) {
          console.log(`      ${app.sampleNegativeExcerpt}`);
        }
      }
      if (r.upgradeHint) {
        console.log(`\n🔒 ${r.upgradeHint}`);
      }
    }
    return;
  }

  if (sub === "compare" || sub === "battlecard") {
    if (!rawKw) {
      console.error(`Error: --keywords is required for \`${sub}\`.`);
      process.exitCode = 1;
      return;
    }
    if (sub === "compare") {
      const matrix = await compareMatrix({
        keywords: rawKw,
        country,
        platform,
        includeIap,
        offline,
      });
      const out = ent.active
        ? { ...matrix, tier: "pro", plan: ent.payload?.plan || "pro" }
        : buildMatrixTeaser(matrix, DEFAULT_CHECKOUT_URL);
      console.log(JSON.stringify(out, null, 2));
      return;
    }
    const card = await generateBattlecard({
      keywords: rawKw,
      country,
      platform,
      includeIap,
      offline,
    });
    if (ent.active) {
      console.log(flags.json ? JSON.stringify({ ...card, tier: "pro" }, null, 2) : card.markdown);
      return;
    }
    const teaser = buildBattlecardTeaser(card, DEFAULT_CHECKOUT_URL);
    console.log(flags.json ? JSON.stringify(teaser, null, 2) : teaser.markdown);
    return;
  }

  console.error(`Unknown subcommand: ${sub}`);
  printHelp();
  process.exitCode = 1;
}

runCli(process.argv.slice(2));
