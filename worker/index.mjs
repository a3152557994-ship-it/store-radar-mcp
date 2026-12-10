/**
 * Store Radar Pro v2.2 — Cloudflare Worker Remote MCP Server (Streamable HTTP) + REST API + Creem Ed25519 Auto-License.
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
  buildProbeTeaser,
  buildMatrixTeaser,
  buildBattlecardTeaser,
  DEFAULT_CHECKOUT_URL,
} from "../src/teaser.mjs";
import {
  verifyProEntitlement,
  verifyCreemWebhookSignature,
  mintOpc1LicenseWeb,
  PRODUCT_SLUG,
} from "../src/license-web.mjs";

const SERVER_NAME = "store-radar-mcp";
const SERVER_VERSION = "2.2.0";
const DEFAULT_PROTOCOL_VERSION = "2025-03-26";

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

const LICENSE_KEY_DESC =
  "Optional OPC1. or Creem Pro license key. Omit for Free Teaser; pass key (or Authorization: Bearer <KEY> header) to unlock full IAP tiers, verbatim 1-3★ quotes & ASO hooks.";

export const REMOTE_MCP_TOOLS = [
  {
    name: "probe_dual_store",
    description:
      "[FREE TEASER / PRO] Live dual-store probe across Apple App Store and Google Play Store for a single keyword. Free returns Top 3 competitor summaries + 1 complaint excerpt; pass OPC1. Pro key to unlock full IAP tiers & all reviews.",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: "object",
      properties: {
        keyword: { type: "string", description: "Search keyword, e.g. 'teleprompter' or 'habit tracker'" },
        country: { type: "string", description: "2-letter storefront code (us, cn, gb, jp, de)", default: "us" },
        platform: { type: "string", enum: ["both", "ios", "android"], default: "both" },
        limit: { type: "number", description: "Top apps per store (1-6)", default: 4 },
        include_iap: { type: "boolean", description: "Fetch live Apple IAP pricing tiers", default: true },
        license_key: { type: "string", description: LICENSE_KEY_DESC },
        use_fixture: { type: "boolean", description: "Use deterministic offline demo data", default: false },
      },
      required: ["keyword"],
    },
  },
  {
    name: "compare_dual_store_matrix",
    description:
      "[FREE TEASER / PRO] Multi-keyword deduplicated iOS + Google Play matrix + bilingual 1-3★ negative review clustering. Free Teaser reveals Top 2 competitors & #1 pain cluster; Pro ($7 3-Day Trial / $39 Lifetime 50% OFF / $129 Agency) unlocks full matrix & verbatim quotes.",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: "object",
      properties: {
        keywords: { type: "array", items: { type: "string" }, description: "2-5 seed keywords to compare" },
        country: { type: "string", default: "us" },
        platform: { type: "string", enum: ["both", "ios", "android"], default: "both" },
        limit_per_keyword: { type: "number", default: 4 },
        include_iap: { type: "boolean", default: true },
        license_key: { type: "string", description: LICENSE_KEY_DESC },
        use_fixture: { type: "boolean", default: false },
      },
      required: ["keywords"],
    },
  },
  {
    name: "generate_commercial_battlecard",
    description:
      "[FREE TEASER / PRO] Generate a Dual-Store (iOS + Google Play) Commercial Battlecard. Free Teaser exposes real 0-100 Opportunity Score, verdict, Top 2 competitors & #1 complaint cluster; Pro ($7 3-Day Trial / $39 Lifetime 50% OFF / $129 Agency) unlocks exact IAP tiers, verbatim quotes, PPP pricing & ASO hooks.",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: "object",
      properties: {
        keywords: { type: "array", items: { type: "string" }, description: "Seed keywords for target niche" },
        country: { type: "string", default: "us" },
        platform: { type: "string", enum: ["both", "ios", "android"], default: "both" },
        include_iap: { type: "boolean", default: true },
        license_key: { type: "string", description: LICENSE_KEY_DESC },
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
  const xKey = request?.headers?.get("x-license-key");
  if (xKey && xKey.trim()) return xKey.trim();
  const auth = request?.headers?.get("authorization") || "";
  if (/^Bearer\s+/i.test(auth)) {
    return auth.replace(/^Bearer\s+/i, "").trim();
  }
  return "";
}

async function checkWorkerEntitlement(request, bodyArgs = {}, env = {}) {
  const key = extractRequestLicenseKey(request, bodyArgs);
  return verifyProEntitlement(key, {
    expectedProduct: PRODUCT_SLUG,
    publicSpkiBase64: env.STORE_RADAR_PUBLIC_KEY_SPKI || undefined,
    creemApiKey: env.CREEM_API_KEY,
    creemBaseUrl: env.CREEM_API_BASE_URL,
    fetcher: env.CREEM_FETCHER,
  });
}

const CREEM_LIVE_PRODUCT_MAP = {
  prod_2Yyxq1YOvF16BdMq13RriL: { product: "store-radar-mcp", defaultPlan: "trial", defaultDays: 4 },
  prod_7jddXN6TgUovCjF2GqmUce: { product: "store-radar-mcp", defaultPlan: "lifetime", defaultDays: 0 },
  prod_7PbchAp3KNiMot36xzTu37: { product: "*", defaultPlan: "all-access", defaultDays: 0 },
  prod_37NJ35WK94qeaMWXPrK9iA: { product: "stylepeek", defaultPlan: "trial", defaultDays: 4 },
  prod_endoEZgiSIJtztuKG5ObL: { product: "stylepeek", defaultPlan: "lifetime", defaultDays: 0 },
  prod_2MfY0OminYlzYFQc8SAouE: { product: "geo-doctor", defaultPlan: "trial", defaultDays: 4 },
  prod_1sKCxLywSDAzsiO7N5Psq6: { product: "geo-doctor", defaultPlan: "lifetime", defaultDays: 0 },
};

function resolveCreemPlan(obj = {}, eventType = "") {
  const rawProd = obj.product;
  const rawOrderProd = obj.order?.product;
  const productId = String(
    (typeof rawProd === "string" ? rawProd : rawProd?.id) ||
      obj.product_id ||
      (typeof rawOrderProd === "string" ? rawOrderProd : rawOrderProd?.id) ||
      obj.items?.[0]?.product_id ||
      "",
  ).trim();
  const mapped = CREEM_LIVE_PRODUCT_MAP[productId] || null;
  const prodName = typeof rawProd === "object" && rawProd ? rawProd.name || "" : "";
  const billingPeriod = String(
    (typeof rawProd === "object" && rawProd ? rawProd.billing_period : "") || obj.billing_period || "",
  ).toLowerCase();
  const text = `${prodName} ${obj.plan || ""} ${billingPeriod} ${eventType}`.toLowerCase();

  if (mapped?.product === "*" || /all-access|agency|bundle|wildcard/.test(text)) {
    return { product: "*", plan: "all-access", days: 0 };
  }
  const targetProduct =
    mapped?.product ||
    (/stylepeek/.test(text) ? "stylepeek" : /geo[\s-]*doctor/.test(text) ? "geo-doctor" : PRODUCT_SLUG);

  if (eventType === "subscription.paid") {
    if (/annual|year|every-year|年/.test(billingPeriod)) {
      return { product: targetProduct, plan: "annual", days: 370 };
    }
    return { product: targetProduct, plan: "monthly", days: 35 };
  }
  if (eventType === "subscription.trialing") {
    return { product: targetProduct, plan: "trial", days: 4 };
  }
  if (mapped) {
    return { product: mapped.product, plan: mapped.defaultPlan, days: mapped.defaultDays };
  }
  if (/trial|sprint|3-day/.test(text)) {
    return { product: targetProduct, plan: "trial", days: 4 };
  }
  if (/month|every-month|月/.test(text)) return { product: targetProduct, plan: "monthly", days: 35 };
  if (/annual|year|every-year|年/.test(text)) return { product: targetProduct, plan: "annual", days: 370 };
  return { product: targetProduct, plan: "lifetime", days: 0 };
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
          summary: "[FREE TEASER / PRO] Probe iOS & Google Play competitors (Free: Top 3 teaser; Pro Bearer key: full IAP tiers & reviews)",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: REMOTE_MCP_TOOLS[0].inputSchema,
              },
            },
          },
          responses: { "200": { description: "Structured competitor probe (free_teaser or pro)" } },
        },
      },
      "/api/v1/compare": {
        post: {
          operationId: "compareDualStoreMatrix",
          summary: "[FREE TEASER / PRO] Multi-keyword matrix + pain clustering (Pro Bearer key unlocks full IAP matrix & quotes)",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: REMOTE_MCP_TOOLS[1].inputSchema,
              },
            },
          },
          responses: { "200": { description: "Competitor matrix (free_teaser or pro)" } },
        },
      },
      "/api/v1/battlecard": {
        post: {
          operationId: "generateCommercialBattlecard",
          summary: "[FREE TEASER / PRO] Dual-Store Commercial Battlecard (Free: Opportunity Score + #1 cluster; Pro Bearer key: full battlecard)",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: REMOTE_MCP_TOOLS[2].inputSchema,
              },
            },
          },
          responses: { "200": { description: "Markdown battlecard + structured summary (free_teaser or pro)" } },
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
      const ent = await checkWorkerEntitlement(request, args, env);
      const checkoutUrl = env.CREEM_CHECKOUT_URL || DEFAULT_CHECKOUT_URL;

      if (name === "probe_dual_store" || name === "probe_keyword") {
        const perStoreLimit = Math.min(Number(args.limit || 4), 6);

        const rawRes = await probeKeyword({
          keyword: args.keyword,
          country: args.country || "us",
          platform: args.platform || "both",
          limit: perStoreLimit,
          includeIap: args.include_iap !== false,
          use_fixture: Boolean(args.use_fixture),
        });

        const payload = ent.active
          ? { ...rawRes, tier: "pro", plan: ent.payload?.plan || "pro" }
          : buildProbeTeaser(rawRes, checkoutUrl);

        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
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
        if (name === "compare_dual_store_matrix" || name === "compare_matrix") {
          const matrix = await compareMatrix({
            keywords: args.keywords,
            country: args.country || "us",
            platform: args.platform || "both",
            limitPerKeyword: Math.min(Number(args.limit_per_keyword || 4), 6),
            includeIap: args.include_iap !== false,
            use_fixture: Boolean(args.use_fixture),
          });
          const payload = ent.active
            ? { ...matrix, tier: "pro", plan: ent.payload?.plan || "pro" }
            : buildMatrixTeaser(matrix, checkoutUrl);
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
          platform: args.platform || "both",
          limitPerKeyword: Math.min(Number(args.limit_per_keyword || 4), 6),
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
        const teaser = buildBattlecardTeaser(card, checkoutUrl);
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              { type: "text", text: teaser.markdown },
              { type: "text", text: JSON.stringify(teaser.agentSummary, null, 2) },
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
        const ent = await checkWorkerEntitlement(request, body, env);
        const checkoutUrl = env.CREEM_CHECKOUT_URL || DEFAULT_CHECKOUT_URL;
        const rawResult = await probeKeyword({
          keyword: body.keyword,
          country: body.country || "us",
          platform: body.platform || "both",
          limit: Math.min(Number(body.limit || 4), 6),
          includeIap: body.include_iap !== false,
          use_fixture: Boolean(body.use_fixture),
        });
        if (ent.active) {
          return jsonResponse({ ok: true, tier: "pro", plan: ent.payload?.plan || "pro", data: rawResult });
        }
        return jsonResponse({
          ok: true,
          tier: "free_teaser",
          reason: ent.reason,
          upgradeUrl: checkoutUrl,
          data: buildProbeTeaser(rawResult, checkoutUrl),
        });
      } catch (err) {
        return jsonResponse({ ok: false, error: err?.message || String(err) }, 400);
      }
    }

    if (request.method === "POST" && (pathname === "/api/v1/compare" || pathname === "/api/v1/battlecard")) {
      try {
        const body = await request.json();
        const ent = await checkWorkerEntitlement(request, body, env);
        const checkoutUrl = env.CREEM_CHECKOUT_URL || DEFAULT_CHECKOUT_URL;
        const params = {
          keywords: body.keywords,
          country: body.country || "us",
          platform: body.platform || "both",
          limitPerKeyword: Math.min(Number(body.limit_per_keyword || 4), 6),
          includeIap: body.include_iap !== false,
          use_fixture: Boolean(body.use_fixture),
        };
        if (pathname === "/api/v1/compare") {
          const matrix = await compareMatrix(params);
          if (ent.active) {
            return jsonResponse({ ok: true, tier: "pro", plan: ent.payload?.plan || "pro", data: matrix });
          }
          return jsonResponse({
            ok: true,
            tier: "free_teaser",
            reason: ent.reason,
            upgradeUrl: checkoutUrl,
            data: buildMatrixTeaser(matrix, checkoutUrl),
          });
        }
        const card = await generateBattlecard(params);
        if (ent.active) {
          return jsonResponse({ ok: true, tier: "pro", plan: ent.payload?.plan || "pro", data: card });
        }
        return jsonResponse({
          ok: true,
          tier: "free_teaser",
          reason: ent.reason,
          upgradeUrl: checkoutUrl,
          data: buildBattlecardTeaser(card, checkoutUrl),
        });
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
        eventType === "subscription.trialing" ||
        eventType === "subscription.paid" ||
        eventType === "order.paid";

      if (isPaidEvent) {
        const checkoutId = String(obj.checkout_id || event.checkout_id || obj.id || "").trim();
        const subId = String(
          (typeof obj.subscription === "string" ? obj.subscription : obj.subscription?.id) ||
            (String(obj.id || "").startsWith("sub_") ? obj.id : "") ||
            "",
        ).trim();
        const txId = String(obj.last_transaction?.id || "").trim();
        const orderId = String(
          obj.order?.id || obj.order_id || obj.last_transaction?.order || event.order_id || "",
        ).trim();
        const lookupKeys =
          eventType === "subscription.paid" && (txId || orderId)
            ? [txId, orderId].filter(Boolean)
            : [checkoutId, orderId, subId].filter(Boolean);
        const saveKeys = [checkoutId, orderId, subId, txId].filter(Boolean);
        const privatePem = env.LICENSE_ED25519_PRIVATE_PEM || env.STORE_RADAR_PRIVATE_KEY_PEM || "";

        if (saveKeys.length > 0) {
          const existing = lookupKeys.length > 0 ? await getStoredLicenseRecord(env, lookupKeys) : null;
          if (existing && !(eventType === "subscription.paid" && existing.plan === "trial")) {
            return jsonResponse({
              ok: true,
              received: true,
              alreadyIssued: true,
              eventType,
              checkout_id: existing.checkout_id,
              order_id: existing.order_id,
              product: existing.product,
              plan: existing.plan,
              license_key: existing.license_key,
            });
          }

          if (privatePem) {
            const email = String(obj.customer?.email || obj.customer_email || "buyer@creem.io").trim();
            const resolved = resolveCreemPlan(obj, eventType);
            const minted = await mintOpc1LicenseWeb(
              {
                product: resolved.product,
                email,
                plan: resolved.plan,
                days: resolved.days,
                orderRef: orderId || txId || checkoutId,
              },
              privatePem,
            );
            if (minted?.token) {
              const record = {
                ok: true,
                found: true,
                product: resolved.product,
                checkout_id: checkoutId || null,
                order_id: orderId || txId || null,
                plan: resolved.plan,
                email,
                license_key: minted.token,
                issued_at: new Date().toISOString(),
              };
              await saveIssuedLicenseRecord(env, saveKeys, record);
              return jsonResponse({
                ok: true,
                received: true,
                issued: true,
                eventType,
                checkout_id: record.checkout_id,
                order_id: record.order_id,
                product: record.product,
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
            if (
              cData.status === "completed" ||
              cData.order?.status === "paid" ||
              cData.subscription?.status === "trialing" ||
              cData.subscription?.status === "active"
            ) {
              const resolvedOrderId = String(
                (typeof cData.order === "string" ? cData.order : cData.order?.id) || orderId || "",
              ).trim();
              const email = String(cData.customer?.email || "buyer@creem.io").trim();
              const subStatus = String(cData.subscription?.status || "").toLowerCase();
              const fallbackEvent =
                subStatus === "trialing"
                  ? "subscription.trialing"
                  : subStatus === "active"
                    ? "subscription.paid"
                    : "checkout.completed";
              const resolved = resolveCreemPlan(cData, fallbackEvent);
              const minted = await mintOpc1LicenseWeb(
                {
                  product: resolved.product,
                  email,
                  plan: resolved.plan,
                  days: resolved.days,
                  orderRef: resolvedOrderId || checkoutId,
                },
                privatePem,
              );
              if (minted?.token) {
                record = await saveIssuedLicenseRecord(env, [checkoutId, resolvedOrderId], {
                  ok: true,
                  found: true,
                  product: resolved.product,
                  checkout_id: checkoutId,
                  order_id: resolvedOrderId || null,
                  plan: resolved.plan,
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
