/**
 * Store Radar Pro v2.1 — Cloudflare Worker Remote MCP Server (Streamable HTTP) + REST API + Creem Ed25519 Auto-License.
 *
 * Endpoints:
 *   GET  /                    -> Service discovery & quick-connect snippets
 *   GET  /health              -> Liveness check
 *   GET  /openapi.json        -> OpenAPI 3.1 schema for AI agents & connectors
 *   POST /mcp                 -> Standard MCP Streamable HTTP JSON-RPC 2.0 endpoint
 *   GET  /mcp                 -> MCP discovery descriptor
 *   POST /api/v1/probe        -> Free dual-store competitor probe (capped at top 3 summaries without Pro key)
 *   POST /api/v1/compare      -> Pro dual-store matrix + pain clustering
 *   POST /api/v1/battlecard   -> Pro dual-store Markdown Commercial Battlecard
 *   POST /webhooks/creem      -> Verified Creem HMAC-SHA256 webhook receiver -> mints & stores Ed25519 OPC1. license
 *   GET  /checkout/license    -> Post-checkout license retrieval (?checkout_id=... or ?order_id=...)
 */

import { probeKeyword, compareMatrix, generateBattlecard } from "../src/radar.mjs";
import {
  verifyProEntitlement,
  verifyCreemWebhookSignature,
  mintOpc1LicenseWeb,
  PRODUCT_SLUG,
} from "../src/license-web.mjs";

const SERVER_NAME = "store-radar-mcp";
const SERVER_VERSION = "2.0.0";
const DEFAULT_PROTOCOL_VERSION = "2025-03-26";
const FREE_PROBE_SUMMARY_LIMIT = 3;

// In-isolate fallback map used alongside Cloudflare KV (`env.LICENSE_KV`) and Cache API
const ISSUED_LICENSES_MEM = new Map();

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-License-Key, Mcp-Session-Id, creem-signature",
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
      "[FREE] Live dual-store quick probe across Apple App Store and Google Play Store for a single keyword (free tier returns top 3 competitor summaries; pass Pro key for full unredacted feed).",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: "object",
      properties: {
        keyword: { type: "string", description: "Search keyword, e.g. 'teleprompter' or 'habit tracker'" },
        country: { type: "string", description: "2-letter storefront code (us, cn, gb, jp, de)", default: "us" },
        platform: { type: "string", enum: ["both", "ios", "android"], default: "both" },
        limit: { type: "number", description: "Top apps per store (free tier capped at 3 total summaries)", default: 3 },
        include_iap: { type: "boolean", description: "Fetch live Apple IAP pricing tiers", default: true },
        license_key: { type: "string", description: "Optional OPC1. or Creem Pro license key to lift 3-item summary cap" },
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

function selectBalancedTopItems(competitors = [], maxItems = FREE_PROBE_SUMMARY_LIMIT) {
  if (competitors.length <= maxItems) return competitors;
  const ios = competitors.filter((c) => c.platform === "ios");
  const android = competitors.filter((c) => c.platform === "android");
  if (ios.length > 0 && android.length > 0) {
    const picked = [];
    let i = 0;
    let a = 0;
    while (picked.length < maxItems && (i < ios.length || a < android.length)) {
      if (i < ios.length && picked.length < maxItems) picked.push(ios[i++]);
      if (a < android.length && picked.length < maxItems) picked.push(android[a++]);
    }
    return picked;
  }
  return competitors.slice(0, maxItems);
}

/**
 * Cap unauthenticated `probe_dual_store` responses to top 3 concise competitor summaries
 * so scrapers cannot abuse the free probe endpoint to reconstruct full Pro battlecards.
 */
function formatFreeProbeSummary(rawProbe, env = {}) {
  const all = Array.isArray(rawProbe?.competitors) ? rawProbe.competitors : [];
  const selected = selectBalancedTopItems(all, FREE_PROBE_SUMMARY_LIMIT);
  const summarized = selected.map((c) => {
    const firstNeg = Array.isArray(c.negativeReviews) && c.negativeReviews[0] ? c.negativeReviews[0] : null;
    return {
      platform: c.platform,
      storeId: c.storeId,
      name: c.name,
      developer: c.developer,
      formattedPrice: c.formattedPrice,
      monetizationModel: c.monetizationModel,
      iapRange: c.iapRange || null,
      rating: c.rating,
      ratingCount: c.ratingCount,
      installs: c.installs || null,
      vulnerabilityScore: c.vulnerabilityScore,
      sampleNegativeExcerpt: firstNeg
        ? `${firstNeg.rating}★ ${String(firstNeg.title || firstNeg.content || "").slice(0, 120)}`
        : null,
      url: c.url,
    };
  });

  const iosCount = summarized.filter((a) => a.platform === "ios").length;
  const androidCount = summarized.filter((a) => a.platform === "android").length;
  const truncatedCount = Math.max(0, all.length - summarized.length);
  const checkoutUrl = env.CREEM_CHECKOUT_URL || "https://a3152557994-ship-it.github.io/store-radar-mcp/";

  return {
    keyword: rawProbe.keyword,
    country: rawProbe.country,
    platform: rawProbe.platform,
    mode: rawProbe.mode,
    tier: "free_summary",
    freeSummaryLimit: FREE_PROBE_SUMMARY_LIMIT,
    competitorCount: summarized.length,
    totalDiscovered: all.length,
    truncatedCount,
    platformBreakdown: { ios: iosCount, android: androidCount },
    ...(rawProbe.warnings ? { warnings: rawProbe.warnings } : {}),
    competitors: summarized,
    upgradeHint:
      truncatedCount > 0
        ? `Free probe returns top ${FREE_PROBE_SUMMARY_LIMIT} summaries (${truncatedCount} more competitors & full 1-3★ review clusters hidden). Unlock Pro ($19 / ¥68 buyout or ¥39 / $14.99 OPC All-Access): ${checkoutUrl}`
        : `Pass an OPC1. Pro key to unlock multi-keyword compare_dual_store_matrix & generate_commercial_battlecard (${checkoutUrl}).`,
  };
}

function buildRemotePaywallText(toolName, status, env = {}) {
  const checkoutUrl = env.CREEM_CHECKOUT_URL || "https://a3152557994-ship-it.github.io/store-radar-mcp/";
  return [
    `🔒 Pro License Required for \`${toolName}\` (${status.reason})`,
    "",
    "Free tier includes `probe_dual_store` (top 3 competitor summaries across iOS App Store + Google Play).",
    "Upgrade to Pro ($19 / ¥68 lifetime buyout or ¥39 / $14.99 OPC All-Access — instant Ed25519 OPC1. key delivery):",
    `- Checkout: ${checkoutUrl}`,
    "- Pass your key via `Authorization: Bearer <KEY>` header or `license_key` parameter.",
  ].join("\n");
}

function resolveCreemPlan(obj = {}, eventType = "") {
  const text = `${obj.product?.name || ""} ${obj.plan || ""} ${obj.billing_period || ""} ${eventType}`.toLowerCase();
  if (/month|月/.test(text)) return "monthly";
  if (/annual|year|年/.test(text)) return "annual";
  return "lifetime";
}

async function getStoredLicenseRecord(env, keys = []) {
  const validKeys = keys.map((k) => String(k || "").trim()).filter(Boolean);
  for (const k of validKeys) {
    const kvKey = `order:${k}`;
    if (env?.LICENSE_KV && typeof env.LICENSE_KV.get === "function") {
      try {
        const raw = await env.LICENSE_KV.get(kvKey);
        if (raw) return JSON.parse(raw);
      } catch {}
    }
    if (ISSUED_LICENSES_MEM.has(kvKey)) {
      return ISSUED_LICENSES_MEM.get(kvKey);
    }
    if (globalThis.caches?.default) {
      try {
        const hit = await globalThis.caches.default.match(
          new Request(`https://license-vault.store-radar.internal/v1/${encodeURIComponent(k)}`),
        );
        if (hit) return await hit.json();
      } catch {}
    }
  }
  return null;
}

async function saveIssuedLicenseRecord(env, keys = [], record) {
  const validKeys = [...new Set(keys.map((k) => String(k || "").trim()).filter(Boolean))];
  const serialized = JSON.stringify(record);
  for (const k of validKeys) {
    const kvKey = `order:${k}`;
    ISSUED_LICENSES_MEM.set(kvKey, record);
    if (env?.LICENSE_KV && typeof env.LICENSE_KV.put === "function") {
      try {
        await env.LICENSE_KV.put(kvKey, serialized, { expirationTtl: 365 * 86400 });
      } catch {}
    }
    if (globalThis.caches?.default) {
      try {
        await globalThis.caches.default.put(
          new Request(`https://license-vault.store-radar.internal/v1/${encodeURIComponent(k)}`),
          new Response(serialized, {
            headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=604800" },
          }),
        );
      } catch {}
    }
  }
  return record;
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
          summary: "[FREE] Probe top 3 iOS & Google Play competitor summaries for one keyword",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: REMOTE_MCP_TOOLS[0].inputSchema,
              },
            },
          },
          responses: { "200": { description: "Structured competitor probe summary" } },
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
      "/checkout/license": {
        get: {
          operationId: "claimCheckoutLicense",
          summary: "Query issued OPC1. Ed25519 license key by Creem checkout_id or order_id",
          parameters: [
            { name: "checkout_id", in: "query", required: false, schema: { type: "string" } },
            { name: "order_id", in: "query", required: false, schema: { type: "string" } },
          ],
          responses: { "200": { description: "Issued OPC1. license record" } },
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
    return null;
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
        const candidateKey = extractRequestLicenseKey(request, args);
        const proStatus = candidateKey
          ? await verifyProEntitlement(candidateKey, {
              expectedProduct: PRODUCT_SLUG,
              publicSpkiBase64: env.STORE_RADAR_PUBLIC_KEY_SPKI,
              creemApiKey: env.CREEM_API_KEY,
              creemBaseUrl: env.CREEM_API_BASE_URL,
            })
          : { active: false };

        const perStoreLimit = proStatus.active
          ? Math.min(Number(args.limit || 4), 6)
          : Math.min(Number(args.limit || 3), 3);

        const rawRes = await probeKeyword({
          keyword: args.keyword,
          country: args.country || "us",
          platform: args.platform || "both",
          limit: perStoreLimit,
          includeIap: args.include_iap !== false,
          use_fixture: Boolean(args.use_fixture),
        });

        const payloadOut = proStatus.active ? rawRes : formatFreeProbeSummary(rawRes, env);
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify(payloadOut, null, 2) }],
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
          checkoutLicense: `${origin}/checkout/license?checkout_id={CHECKOUT_ID}`,
          creemWebhook: `${origin}/webhooks/creem`,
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
        const key = extractRequestLicenseKey(request, body);
        const proStatus = key
          ? await verifyProEntitlement(key, {
              expectedProduct: PRODUCT_SLUG,
              publicSpkiBase64: env.STORE_RADAR_PUBLIC_KEY_SPKI,
              creemApiKey: env.CREEM_API_KEY,
              creemBaseUrl: env.CREEM_API_BASE_URL,
            })
          : { active: false };

        const rawResult = await probeKeyword({
          keyword: body.keyword,
          country: body.country || "us",
          platform: body.platform || "both",
          limit: proStatus.active ? Math.min(Number(body.limit || 4), 6) : Math.min(Number(body.limit || 3), 3),
          includeIap: body.include_iap !== false,
          use_fixture: Boolean(body.use_fixture),
        });
        const data = proStatus.active ? rawResult : formatFreeProbeSummary(rawResult, env);
        return jsonResponse({ ok: true, tier: proStatus.active ? "pro" : "free_summary", data });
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

    // Verified Creem Webhook -> Mint & Persist Official Ed25519 `OPC1.` License Key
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

      const eventType = String(event.eventType || event.type || "unknown");
      const obj = event.object || event.data || {};
      const isPaidEvent =
        eventType === "checkout.completed" ||
        eventType === "subscription.paid" ||
        eventType === "order.paid";

      if (isPaidEvent) {
        const checkoutId = String(obj.id || obj.checkout_id || event.checkout_id || "").trim();
        const orderId = String(obj.order?.id || obj.order_id || event.order_id || "").trim();
        const orderKeys = [checkoutId, orderId].filter(Boolean);
        const privatePem = env.LICENSE_ED25519_PRIVATE_PEM || env.STORE_RADAR_PRIVATE_KEY_PEM || "";

        if (orderKeys.length > 0) {
          const existing = await getStoredLicenseRecord(env, orderKeys);
          if (existing) {
            return jsonResponse({
              ok: true,
              received: true,
              alreadyIssued: true,
              eventType,
              checkout_id: existing.checkout_id,
              order_id: existing.order_id,
              plan: existing.plan,
              license_key: existing.license_key,
            });
          }

          if (privatePem) {
            const email = String(obj.customer?.email || obj.customer_email || "buyer@creem.io").trim();
            const plan = resolveCreemPlan(obj, eventType);
            const minted = await mintOpc1LicenseWeb(
              {
                product: PRODUCT_SLUG,
                email,
                plan,
                orderRef: orderId || checkoutId,
              },
              privatePem,
            );
            if (minted?.token) {
              const record = {
                ok: true,
                found: true,
                product: PRODUCT_SLUG,
                checkout_id: checkoutId || null,
                order_id: orderId || null,
                plan,
                email,
                license_key: minted.token,
                issued_at: new Date().toISOString(),
              };
              await saveIssuedLicenseRecord(env, orderKeys, record);
              return jsonResponse({
                ok: true,
                received: true,
                issued: true,
                eventType,
                checkout_id: record.checkout_id,
                order_id: record.order_id,
                plan: record.plan,
                license_key: record.license_key,
              });
            }
          }
        }
      }

      return jsonResponse({
        ok: true,
        received: true,
        issued: false,
        eventType,
        id: event.id || null,
      });
    }

    // Post-Payment License Retrieval Endpoint: GET /checkout/license?checkout_id=...
    if (request.method === "GET" && pathname === "/checkout/license") {
      const checkoutId = (url.searchParams.get("checkout_id") || "").trim();
      const orderId = (url.searchParams.get("order_id") || "").trim();
      if (!checkoutId && !orderId) {
        return jsonResponse(
          { ok: false, error: "MISSING_CHECKOUT_ID", message: "Provide ?checkout_id=... or ?order_id=..." },
          400,
          { "Cache-Control": "no-store" },
        );
      }

      let record = await getStoredLicenseRecord(env, [checkoutId, orderId]);

      // Live Creem API fallback if buyer queries slightly before webhook delivery
      const privatePem = env.LICENSE_ED25519_PRIVATE_PEM || env.STORE_RADAR_PRIVATE_KEY_PEM || "";
      if (!record && checkoutId && env.CREEM_API_KEY && privatePem) {
        try {
          const apiBase = String(env.CREEM_API_BASE_URL || "https://api.creem.io/v1").replace(/\/+$/, "");
          const fetcher = env.CREEM_FETCHER || globalThis.fetch;
          const r = await fetcher(`${apiBase}/checkouts?checkout_id=${encodeURIComponent(checkoutId)}`, {
            headers: { "x-api-key": env.CREEM_API_KEY },
            signal: AbortSignal.timeout(6000),
          });
          if (r.ok) {
            const cData = await r.json();
            if (cData.status === "completed" || cData.order?.status === "paid") {
              const resolvedOrderId = String(cData.order?.id || orderId || "").trim();
              const email = String(cData.customer?.email || "buyer@creem.io").trim();
              const plan = resolveCreemPlan(cData, "checkout.completed");
              const minted = await mintOpc1LicenseWeb(
                {
                  product: PRODUCT_SLUG,
                  email,
                  plan,
                  orderRef: resolvedOrderId || checkoutId,
                },
                privatePem,
              );
              if (minted?.token) {
                record = await saveIssuedLicenseRecord(env, [checkoutId, resolvedOrderId], {
                  ok: true,
                  found: true,
                  product: PRODUCT_SLUG,
                  checkout_id: checkoutId,
                  order_id: resolvedOrderId || null,
                  plan,
                  email,
                  license_key: minted.token,
                  issued_at: new Date().toISOString(),
                });
              }
            }
          }
        } catch {}
      }

      if (!record) {
        return jsonResponse(
          {
            ok: false,
            found: false,
            status: "pending_or_not_found",
            checkout_id: checkoutId || null,
            order_id: orderId || null,
          },
          404,
          { "Cache-Control": "no-store" },
        );
      }

      return jsonResponse(record, 200, { "Cache-Control": "no-store" });
    }

    return jsonResponse({ ok: false, error: "Not Found" }, 404);
  },
};
