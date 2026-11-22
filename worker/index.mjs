/**
 * Store Radar Pro v2.0 — Cloudflare Worker Remote MCP Server (Streamable HTTP) + REST API + Creem Billing.
 *
 * Endpoints:
 *   GET  /                    -> Service discovery & quick-connect snippets
 *   GET  /health              -> Liveness check
 *   GET  /openapi.json        -> OpenAPI 3.1 schema for AI agents & connectors
 *   POST /mcp                 -> Standard MCP Streamable HTTP JSON-RPC 2.0 endpoint
 *   GET  /mcp                 -> MCP discovery descriptor
 *   POST /api/v1/probe        -> Free dual-store competitor probe (rate-limited)
 *   POST /api/v1/compare      -> Pro dual-store matrix + pain clustering
 *   POST /api/v1/battlecard   -> Pro dual-store Markdown Commercial Battlecard
 *   POST /webhooks/creem      -> Verified Creem HMAC-SHA256 webhook receiver
 */

import { probeKeyword, compareMatrix, generateBattlecard } from "../src/radar.mjs";
import { verifyProEntitlement, verifyCreemWebhookSignature, PRODUCT_SLUG } from "../src/license-web.mjs";

const SERVER_NAME = "store-radar-mcp";
const SERVER_VERSION = "2.0.0";
const DEFAULT_PROTOCOL_VERSION = "2025-03-26";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-License-Key, Mcp-Session-Id",
};

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
};

export const REMOTE_MCP_TOOLS = [
  {
    name: "probe_dual_store",
    description:
      "[FREE] Live dual-store probe across Apple App Store (with real In-App Purchase tiers) and Google Play Store (with installs, IAP ranges & 1-3★ reviews) for a single keyword. Best for quick app market validation.",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: "object",
      properties: {
        keyword: { type: "string", description: "Search keyword, e.g. 'teleprompter' or 'habit tracker'" },
        country: { type: "string", description: "2-letter storefront code (us, cn, gb, jp, de)", default: "us" },
        platform: { type: "string", enum: ["both", "ios", "android"], default: "both" },
        limit: { type: "number", description: "Top apps per store (1-6)", default: 4 },
        include_iap: { type: "boolean", description: "Fetch live Apple IAP pricing tiers", default: true },
        use_fixture: { type: "boolean", description: "Use deterministic offline demo data", default: false },
      },
      required: ["keyword"],
    },
  },
  {
    name: "compare_dual_store_matrix",
    description:
      "[PRO] Multi-keyword deduplicated iOS + Google Play competitor pricing/IAP matrix + bilingual 1-3★ negative review pain clustering. Pass Creem or OPC1. key in Authorization Bearer header or `license_key`.",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: "object",
      properties: {
        keywords: { type: "array", items: { type: "string" }, description: "2-5 seed keywords to compare" },
        country: { type: "string", default: "us" },
        platform: { type: "string", enum: ["both", "ios", "android"], default: "both" },
        limit_per_keyword: { type: "number", default: 4 },
        include_iap: { type: "boolean", default: true },
        license_key: { type: "string", description: "Optional Creem or OPC1. Pro license key" },
        use_fixture: { type: "boolean", default: false },
      },
      required: ["keywords"],
    },
  },
  {
    name: "generate_commercial_battlecard",
    description:
      "[PRO] Generate a ready-to-ship Dual-Store (iOS + Google Play) Commercial Battlecard with 0-100 Opportunity Score, real IAP pricing tiers, clustered 1-3★ user complaints, buyout pricing anchor, and ASO title hooks.",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: "object",
      properties: {
        keywords: { type: "array", items: { type: "string" }, description: "Seed keywords for target niche" },
        country: { type: "string", default: "us" },
        platform: { type: "string", enum: ["both", "ios", "android"], default: "both" },
        include_iap: { type: "boolean", default: true },
        license_key: { type: "string", description: "Optional Creem or OPC1. Pro license key" },
        use_fixture: { type: "boolean", default: false },
      },
      required: ["keywords"],
    },
  },
];

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function extractRequestLicenseKey(request, bodyArgs = {}) {
  if (bodyArgs && typeof bodyArgs.license_key === "string" && bodyArgs.license_key.trim()) {
    return bodyArgs.license_key.trim();
  }
  const xKey = request.headers.get("x-license-key");
  if (xKey && xKey.trim()) return xKey.trim();
  const auth = request.headers.get("authorization") || "";
  if (/^Bearer\s+/i.test(auth)) {
    return auth.replace(/^Bearer\s+/i, "").trim();
  }
  return "";
}

function buildRemotePaywallText(toolName, status, env = {}) {
  const checkoutUrl = env.CREEM_CHECKOUT_URL || "https://a3152557994-ship-it.github.io/store-radar-mcp/";
  return [
    `🔒 Pro License Required for \`${toolName}\` (${status.reason})`,
    "",
    "Free tier includes `probe_dual_store` across iOS App Store + Google Play.",
    "Upgrade to Pro ($9/mo or $19 lifetime via Creem — instant license key delivery):",
    `- Checkout: ${checkoutUrl}`,
    "- Pass your key via `Authorization: Bearer <KEY>` header or `license_key` parameter.",
  ].join("\n");
}

function buildOpenApiSchema(origin) {
  return {
    openapi: "3.1.0",
    info: {
      title: "Store Radar Pro — Dual-Store iOS & Google Play Intelligence API",
      version: SERVER_VERSION,
      description:
        "Live Apple App Store + Google Play competitor pricing, real IAP tiers, 1-3★ negative review pain clustering, and commercial battlecards.",
    },
    servers: [{ url: origin }],
    paths: {
      "/api/v1/probe": {
        post: {
          operationId: "probeDualStore",
          summary: "[FREE] Probe top iOS & Google Play competitors + 1-3★ reviews for one keyword",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: REMOTE_MCP_TOOLS[0].inputSchema,
              },
            },
          },
          responses: { "200": { description: "Structured competitor probe result" } },
        },
      },
      "/api/v1/battlecard": {
        post: {
          operationId: "generateCommercialBattlecard",
          summary: "[PRO] Generate full Dual-Store Commercial Battlecard (requires Bearer license key)",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: REMOTE_MCP_TOOLS[2].inputSchema,
              },
            },
          },
          responses: { "200": { description: "Markdown battlecard + structured summary" } },
        },
      },
    },
  };
}

export async function handleRemoteMcpRpc(msg, request, env = {}) {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") {
    return {
      jsonrpc: "2.0",
      id: msg?.id ?? null,
      error: { code: -32600, message: "Invalid JSON-RPC 2.0 request" },
    };
  }
  if (!("id" in msg)) {
    return null; // Notification
  }

  const { id, method, params = {} } = msg;

  try {
    if (method === "initialize") {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: params?.protocolVersion || DEFAULT_PROTOCOL_VERSION,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
        },
      };
    }
    if (method === "ping") {
      return { jsonrpc: "2.0", id, result: {} };
    }
    if (method === "tools/list") {
      return { jsonrpc: "2.0", id, result: { tools: REMOTE_MCP_TOOLS } };
    }
    if (method === "tools/call") {
      const name = params?.name;
      const args = params?.arguments || {};

      if (name === "probe_dual_store" || name === "probe_keyword") {
        const res = await probeKeyword({
          keyword: args.keyword,
          country: args.country || "us",
          platform: args.platform || "both",
          limit: Math.min(Number(args.limit || 4), 6),
          includeIap: args.include_iap !== false,
          use_fixture: Boolean(args.use_fixture),
        });
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify(res, null, 2) }],
            isError: false,
          },
        };
      }

      if (
        name === "compare_dual_store_matrix" ||
        name === "compare_matrix" ||
        name === "generate_commercial_battlecard" ||
        name === "generate_battlecard"
      ) {
        const key = extractRequestLicenseKey(request, args);
        const status = await verifyProEntitlement(key, {
          expectedProduct: PRODUCT_SLUG,
          publicSpkiBase64: env.STORE_RADAR_PUBLIC_KEY_SPKI,
          creemApiKey: env.CREEM_API_KEY,
          creemBaseUrl: env.CREEM_API_BASE_URL,
        });
        if (!status.active) {
          return {
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: buildRemotePaywallText(name, status, env) }],
              isError: true,
            },
          };
        }

        if (name === "compare_dual_store_matrix" || name === "compare_matrix") {
          const matrix = await compareMatrix({
            keywords: args.keywords,
            country: args.country || "us",
            platform: args.platform || "both",
            limitPerKeyword: Math.min(Number(args.limit_per_keyword || 4), 6),
            includeIap: args.include_iap !== false,
            use_fixture: Boolean(args.use_fixture),
          });
          return {
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: JSON.stringify(matrix, null, 2) }],
              isError: false,
            },
          };
        }

        const card = await generateBattlecard({
          keywords: args.keywords,
          country: args.country || "us",
          platform: args.platform || "both",
          limitPerKeyword: Math.min(Number(args.limit_per_keyword || 4), 6),
          includeIap: args.include_iap !== false,
          use_fixture: Boolean(args.use_fixture),
        });
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              { type: "text", text: card.markdown },
              { type: "text", text: JSON.stringify(card.agentSummary, null, 2) },
            ],
            isError: false,
          },
        };
      }

      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Unknown tool: ${name}` },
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
      error: { code: -32000, message: err?.message || String(err) },
    };
  }
}

export default {
  async fetch(request, env = {}) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const { pathname, origin } = url;

    if (request.method === "GET" && (pathname === "/" || pathname === "/health")) {
      return jsonResponse({
        ok: true,
        service: SERVER_NAME,
        version: SERVER_VERSION,
        platforms: ["ios", "android"],
        endpoints: {
          mcp: `${origin}/mcp`,
          openapi: `${origin}/openapi.json`,
          probe: `${origin}/api/v1/probe`,
          compare: `${origin}/api/v1/compare`,
          battlecard: `${origin}/api/v1/battlecard`,
        },
        docs: "https://a3152557994-ship-it.github.io/store-radar-mcp/",
      });
    }

    if (request.method === "GET" && pathname === "/openapi.json") {
      return jsonResponse(buildOpenApiSchema(origin));
    }

    if (pathname === "/mcp") {
      if (request.method === "GET") {
        return jsonResponse({
          name: SERVER_NAME,
          version: SERVER_VERSION,
          transport: "streamable-http",
          protocolVersion: DEFAULT_PROTOCOL_VERSION,
          endpoint: `${origin}/mcp`,
          tools: REMOTE_MCP_TOOLS.map((t) => ({ name: t.name, description: t.description })),
        });
      }
      if (request.method === "POST") {
        let body;
        try {
          body = await request.json();
        } catch {
          return jsonResponse(
            { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Invalid JSON body" } },
            400,
          );
        }
        if (Array.isArray(body)) {
          const replies = (await Promise.all(body.map((m) => handleRemoteMcpRpc(m, request, env)))).filter(Boolean);
          return replies.length === 0 ? new Response(null, { status: 202, headers: CORS_HEADERS }) : jsonResponse(replies);
        }
        const reply = await handleRemoteMcpRpc(body, request, env);
        if (reply === null) {
          return new Response(null, { status: 202, headers: CORS_HEADERS });
        }
        return jsonResponse(reply);
      }
      return jsonResponse({ error: "Method Not Allowed" }, 405);
    }

    if (request.method === "POST" && pathname === "/api/v1/probe") {
      try {
        const body = await request.json();
        const result = await probeKeyword({
          keyword: body.keyword,
          country: body.country || "us",
          platform: body.platform || "both",
          limit: Math.min(Number(body.limit || 4), 6),
          includeIap: body.include_iap !== false,
          use_fixture: Boolean(body.use_fixture),
        });
        return jsonResponse({ ok: true, data: result });
      } catch (err) {
        return jsonResponse({ ok: false, error: err?.message || String(err) }, 400);
      }
    }

    if (request.method === "POST" && (pathname === "/api/v1/compare" || pathname === "/api/v1/battlecard")) {
      try {
        const body = await request.json();
        const key = extractRequestLicenseKey(request, body);
        const status = await verifyProEntitlement(key, {
          expectedProduct: PRODUCT_SLUG,
          publicSpkiBase64: env.STORE_RADAR_PUBLIC_KEY_SPKI,
          creemApiKey: env.CREEM_API_KEY,
          creemBaseUrl: env.CREEM_API_BASE_URL,
        });
        if (!status.active) {
          return jsonResponse(
            {
              ok: false,
              error: "PRO_LICENSE_REQUIRED",
              reason: status.reason,
              checkoutUrl: env.CREEM_CHECKOUT_URL || "https://a3152557994-ship-it.github.io/store-radar-mcp/",
            },
            402,
          );
        }
        const params = {
          keywords: body.keywords,
          country: body.country || "us",
          platform: body.platform || "both",
          limitPerKeyword: Math.min(Number(body.limit_per_keyword || 4), 6),
          includeIap: body.include_iap !== false,
          use_fixture: Boolean(body.use_fixture),
        };
        const data =
          pathname === "/api/v1/compare" ? await compareMatrix(params) : await generateBattlecard(params);
        return jsonResponse({ ok: true, provider: status.provider, data });
      } catch (err) {
        return jsonResponse({ ok: false, error: err?.message || String(err) }, 400);
      }
    }

    if (request.method === "POST" && pathname === "/webhooks/creem") {
      const rawText = await request.text();
      const sig = request.headers.get("creem-signature") || "";
      const valid = await verifyCreemWebhookSignature(rawText, sig, env.CREEM_WEBHOOK_SECRET || "");
      if (!valid) {
        return jsonResponse({ ok: false, error: "INVALID_CREEM_SIGNATURE" }, 401);
      }
      let event = {};
      try {
        event = JSON.parse(rawText);
      } catch {
        return jsonResponse({ ok: false, error: "INVALID_JSON" }, 400);
      }
      return jsonResponse({
        ok: true,
        received: true,
        eventType: event.eventType || event.type || "unknown",
        id: event.id || null,
      });
    }

    return jsonResponse({ ok: false, error: "Not Found" }, 404);
  },
};
