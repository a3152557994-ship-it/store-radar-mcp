import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { verifyLicense, activateLicense, getLicenseStatus, PUBLIC_SPKI_BASE64 } from "../src/license.mjs";
import { clusterNegativeReviews, compareMatrix, generateBattlecard, probeKeyword } from "../src/radar.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BIN_PATH = path.resolve(__dirname, "../bin/store-radar-mcp.mjs");

function createTestKeyPairAndSigner() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const spkiB64 = publicKey.export({ format: "der", type: "spki" }).toString("base64");

  const signToken = (payload) => {
    const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
    const sigB64 = crypto.sign(null, Buffer.from(`OPC1.${payloadB64}`, "utf8"), privateKey).toString("base64url");
    return `OPC1.${payloadB64}.${sigB64}`;
  };

  return { spkiB64, signToken };
}

test("Ed25519 OPC1 license verifier accepts valid product/wildcard tokens and rejects tampering", () => {
  assert.equal(PUBLIC_SPKI_BASE64, "MCowBQYDK2VwAyEAP5NCVP7CT0tgaGLSGMe4r87SjYRWTM6gN6igBZYSXys=");

  const { spkiB64, signToken } = createTestKeyPairAndSigner();
  const now = Math.floor(Date.now() / 1000);

  const validToken = signToken({
    v: 1,
    p: "store-radar-mcp",
    e: "indie@example.com",
    plan: "lifetime",
    iat: now,
    exp: 0,
  });
  const resValid = verifyLicense(validToken, "store-radar-mcp", spkiB64);
  assert.equal(resValid.valid, true);
  assert.equal(resValid.payload.p, "store-radar-mcp");

  // Wildcard "*" license should also pass
  const wildcardToken = signToken({
    v: 1,
    p: "*",
    e: "bundle@example.com",
    plan: "all-access",
    iat: now,
    exp: now + 3600,
  });
  assert.equal(verifyLicense(wildcardToken, "store-radar-mcp", spkiB64).valid, true);

  // Tampered payload rejected
  const [, , origSig] = validToken.split(".");
  const tamperedPayloadB64 = Buffer.from(
    JSON.stringify({ v: 1, p: "store-radar-mcp", e: "hacker@example.com", plan: "pro", iat: now, exp: 0 }),
  ).toString("base64url");
  const tamperedToken = `OPC1.${tamperedPayloadB64}.${origSig}`;
  const resTampered = verifyLicense(tamperedToken, "store-radar-mcp", spkiB64);
  assert.equal(resTampered.valid, false);
  assert.equal(resTampered.reason, "BAD_SIGNATURE");

  // Product mismatch rejected
  const wrongProductToken = signToken({
    v: 1,
    p: "other-product",
    e: "indie@example.com",
    plan: "pro",
    iat: now,
    exp: 0,
  });
  const resMismatch = verifyLicense(wrongProductToken, "store-radar-mcp", spkiB64);
  assert.equal(resMismatch.valid, false);
  assert.equal(resMismatch.reason, "PRODUCT_MISMATCH");

  // Expired token rejected
  const expiredToken = signToken({
    v: 1,
    p: "store-radar-mcp",
    e: "indie@example.com",
    plan: "trial",
    iat: now - 7200,
    exp: now - 60,
  });
  const resExpired = verifyLicense(expiredToken, "store-radar-mcp", spkiB64);
  assert.equal(resExpired.valid, false);
  assert.equal(resExpired.reason, "EXPIRED");

  // Activate & persist to temporary path
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "store-radar-test-"));
  const licFile = path.join(tmpDir, "license.json");
  const act = activateLicense(validToken, { pubSpkiBase64: spkiB64, licensePath: licFile });
  assert.equal(act.ok, true);

  const status = getLicenseStatus({ pubSpkiBase64: spkiB64, licensePath: licFile });
  assert.equal(status.active, true);
  assert.equal(status.tier, "pro");
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("Pain-point clustering engine groups bilingual 1-3 star reviews and extracts wedges", () => {
  const sampleReviews = [
    { rating: 1, appName: "AppA", title: "免费试用陷阱自动扣费198", content: "半夜自动续费扣了我198元，订阅太贵了" },
    { rating: 1, appName: "AppB", title: "$60/year auto-renew rip-off", content: "Predatory subscription paywall for basic features" },
    { rating: 2, appName: "AppA", title: "更新后频繁闪退卡死", content: "录制5分钟必黑屏闪退，刚写的稿子全部丢失" },
    { rating: 2, appName: "AppC", title: "Forced login + popup ads", content: "Forces phone number sign up and shows full-screen ads" },
  ];

  const clustered = clusterNegativeReviews(sampleReviews);
  assert.equal(clustered.totalNegativeReviews, 4);
  assert.ok(clustered.clusters.length >= 3);

  const subCluster = clustered.clusters.find((c) => c.id === "subscription_fatigue");
  assert.ok(subCluster, "Expected subscription_fatigue cluster");
  assert.equal(subCluster.count, 2);
  assert.equal(subCluster.affectedAppCount, 2);

  const crashCluster = clustered.clusters.find((c) => c.id === "bugs_crashes");
  assert.ok(crashCluster, "Expected bugs_crashes cluster");
  assert.equal(crashCluster.count, 1);
});

test("compareMatrix deduplicates multi-keyword apps and generateBattlecard outputs Markdown", async () => {
  const matrix = await compareMatrix({
    keywords: ["提词器", "悬浮提词", "口播提词"],
    country: "cn",
    offline: true,
  });
  assert.equal(matrix.uniqueCompetitorCount, 5);
  assert.ok(matrix.competitors[0].matchedKeywords.length >= 2);
  assert.ok(matrix.painClustering.totalNegativeReviews >= 10);

  const card = await generateBattlecard({
    keywords: ["habit tracker", "daily routine"],
    country: "us",
    offline: true,
  });
  assert.ok(card.opportunityScore >= 50 && card.opportunityScore <= 100);
  assert.match(card.markdown, /# Store Radar Commercial Battlecard/);
  assert.match(card.markdown, /Competitor Pricing & Vulnerability Matrix/);
  assert.match(card.markdown, /Clustered 1–3★ Pain Points/);
});

test("MCP JSON-RPC 2.0 stdio server handles initialize, tools/list, and tools/call (free + Pro gate)", async () => {
  const { spkiB64, signToken } = createTestKeyPairAndSigner();
  const proToken = signToken({
    v: 1,
    p: "store-radar-mcp",
    e: "mcp-pro@example.com",
    plan: "lifetime",
    iat: Math.floor(Date.now() / 1000),
    exp: 0,
  });

  const tmpLicensePath = path.join(os.tmpdir(), `nonexistent-radar-${Date.now()}.json`);
  const child = spawn(process.execPath, [BIN_PATH], {
    env: {
      ...process.env,
      STORE_RADAR_PUBLIC_KEY_SPKI: spkiB64,
      STORE_RADAR_LICENSE_PATH: tmpLicensePath,
      STORE_RADAR_LICENSE_KEY: "",
    },
    stdio: ["pipe", "pipe", "pipe"],
  });

  const responses = new Map();
  let stdoutBuf = "";
  child.stdout.on("data", (chunk) => {
    stdoutBuf += chunk.toString("utf8");
    const lines = stdoutBuf.split("\n");
    stdoutBuf = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      const parsed = JSON.parse(line);
      if ("id" in parsed) {
        responses.set(parsed.id, parsed);
      }
    }
  });

  const sendRpc = (msg) => {
    child.stdin.write(`${JSON.stringify(msg)}\n`);
  };

  const waitForId = (id, timeoutMs = 4000) =>
    new Promise((resolve, reject) => {
      const start = Date.now();
      const timer = setInterval(() => {
        if (responses.has(id)) {
          clearInterval(timer);
          resolve(responses.get(id));
        } else if (Date.now() - start > timeoutMs) {
          clearInterval(timer);
          reject(new Error(`Timed out waiting for JSON-RPC id=${id}`));
        }
      }, 15);
    });

  try {
    // 1. initialize + notification
    sendRpc({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "1.0" } },
    });
    const initRes = await waitForId(1);
    assert.equal(initRes.result.serverInfo.name, "store-radar-mcp");

    sendRpc({ jsonrpc: "2.0", method: "notifications/initialized" });

    // 2. tools/list
    sendRpc({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
    const listRes = await waitForId(2);
    const toolNames = listRes.result.tools.map((t) => t.name);
    assert.deepEqual(toolNames, ["probe_keyword", "compare_matrix", "generate_battlecard"]);

    // 3. Free Teaser `probe_keyword` works without license -> caps at 3 summaries & redacts full reviews/IAP tiers
    sendRpc({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "probe_keyword", arguments: { keyword: "提词器", country: "cn", use_fixture: true } },
    });
    const probeRes = await waitForId(3);
    assert.equal(probeRes.result.isError, false);
    const probeData = JSON.parse(probeRes.result.content[0].text);
    assert.equal(probeData.tier, "free_teaser");
    assert.equal(probeData.competitorCount, 3);
    assert.equal(probeData.totalDiscovered, 5);
    assert.equal(probeData.competitors[0].negativeReviews, undefined);

    // 4. `compare_matrix` without key returns Teaser (Top 2 + #1 cluster + locked IAP)
    sendRpc({
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "compare_matrix", arguments: { keywords: ["提词器", "悬浮提词"], country: "cn", use_fixture: true } },
    });
    const matrixRes = await waitForId(4);
    assert.equal(matrixRes.result.isError, false);
    const matrixData = JSON.parse(matrixRes.result.content[0].text);
    assert.equal(matrixData.tier, "free_teaser");
    assert.equal(matrixData.competitors.length, 2);
    assert.match(matrixData.competitors[0].iapPricing, /Pro Locked/);
    assert.equal(matrixData.painClustering.clusters.length, 1);
    assert.ok(matrixData.painClustering.clusters[0].label && !String(matrixData.painClustering.clusters[0].label).includes("undefined"));

    // 5. `generate_battlecard` without key returns Free Teaser with Opportunity Score but locked IAP & quotes
    sendRpc({
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: {
        name: "generate_battlecard",
        arguments: {
          keywords: ["提词器", "悬浮提词"],
          country: "cn",
          use_fixture: true,
        },
      },
    });
    const freeBattleRes = await waitForId(5);
    assert.equal(freeBattleRes.result.isError, false);
    assert.match(freeBattleRes.result.content[0].text, /FREE TEASER/);
    assert.match(freeBattleRes.result.content[0].text, /Opportunity Score/);
    assert.match(freeBattleRes.result.content[0].text, /PRO LOCKED/);
    assert.doesNotMatch(freeBattleRes.result.content[0].text, /\bundefined\b/);
    assert.doesNotMatch(freeBattleRes.result.content[0].text, /## 3\. Suggested ASO/);
    const freeSummary = JSON.parse(freeBattleRes.result.content[1].text);
    assert.equal(freeSummary.tier, "free_teaser");
    assert.ok(freeSummary.opportunityScore >= 50);

    // 6. `generate_battlecard` with valid Pro token unlocks 100% full Battlecard
    sendRpc({
      jsonrpc: "2.0",
      id: 6,
      method: "tools/call",
      params: {
        name: "generate_battlecard",
        arguments: {
          keywords: ["提词器", "悬浮提词"],
          country: "cn",
          license_key: proToken,
          use_fixture: true,
        },
      },
    });
    const battleRes = await waitForId(6);
    assert.equal(battleRes.result.isError, false);
    assert.match(battleRes.result.content[0].text, /# Store Radar Commercial Battlecard:/);
    assert.doesNotMatch(battleRes.result.content[0].text, /FREE TEASER/);
    const proSummary = JSON.parse(battleRes.result.content[1].text);
    assert.equal(proSummary.tier, "pro");
  } finally {
    child.kill();
  }
});

test("CLI `probe --country cn --keywords ... --offline --json` returns Free Teaser without key", () => {
  const stdout = execFileSync(
    process.execPath,
    [BIN_PATH, "probe", "--country", "cn", "--keywords", "提词器", "--offline", "--json"],
    {
      encoding: "utf8",
      env: { ...process.env, STORE_RADAR_LICENSE_PATH: path.join(os.tmpdir(), `no-lic-${Date.now()}.json`), STORE_RADAR_LICENSE_KEY: "" },
    },
  );
  const parsed = JSON.parse(stdout);
  assert.equal(parsed.country, "cn");
  assert.equal(parsed.tier, "free_teaser");
  assert.equal(parsed.competitorCount, 3);
  assert.equal(parsed.totalDiscovered, 5);
});

test("Apple IAP parser extracts structured textPair tiers from serialized-server-data JSON", async () => {
  const { parseAppleIapsFromHtml, summarizeIapTiers } = await import("../src/apple-iap.mjs");
  const sampleHtml = `
    <html><head></head><body>
    <script id="serialized-server-data" type="application/json">${JSON.stringify({
      data: [
        {
          shelves: [
            {
              items: [
                {
                  $kind: "Annotation",
                  title: "In-App Purchases",
                  items: [
                    { $kind: "textPair", leadingText: "Weekly Pro Plan", trailingText: "$6.99" },
                    { $kind: "textPair", leadingText: "Annual Pro Subscription", trailingText: "$59.99" },
                    { $kind: "textPair", leadingText: "Lifetime Buyout", trailingText: "$19.99" },
                  ],
                },
              ],
            },
          ],
        },
      ],
    })}</script>
    </body></html>
  `;
  const items = parseAppleIapsFromHtml(sampleHtml);
  assert.equal(items.length, 3);
  const summary = summarizeIapTiers(items);
  assert.equal(summary.hasWeeklySub, true);
  assert.equal(summary.hasYearlySub, true);
  assert.equal(summary.hasLifetimeBuyout, true);
  assert.equal(summary.priceRange, "$6.99 – $59.99");
});

test("Google Play HTML & oCPfdb RPC parsers extract installs, IAP range, and 1-3★ reviews", async () => {
  const { parseGooglePlayAppHtml, parseGooglePlayReviewsRpc } = await import("../src/google-play.mjs");
  const fakeHtml = `
    <script type="application/ld+json">${JSON.stringify({
      name: "PromptMaster Android",
      description: "Floating teleprompter with monthly Pro plan.",
      applicationCategory: "PRODUCTIVITY",
      author: { name: "PromptLab" },
      aggregateRating: { ratingValue: "3.85", ratingCount: "4200" },
      offers: [{ price: "0", priceCurrency: "USD" }],
    })}</script>
    <div>["100,000+",100000,145000,"100K+"]</div>
    <div>["$4.99 - $49.99 per item",[0]] Contains ads</div>
  `;
  const app = parseGooglePlayAppHtml("com.prompt.master", fakeHtml, "us");
  assert.equal(app.platform, "android");
  assert.equal(app.installs, "100K+");
  assert.equal(app.iapRange, "$4.99 - $49.99 per item");
  assert.equal(app.containsAds, true);
  assert.equal(app.rating, 3.85);

  const innerJson = JSON.stringify([
    [
      ["rev-1", ["Alice"], 1, null, "Overpriced auto-renew subscription and crashes constantly!", [1760000000, 0], 0, null, null, null, "2.3.1"],
    ],
  ]);
  const rpcRaw = `)]}'\n\n${JSON.stringify([["wrb.fr", "oCPfdb", innerJson]])}`;
  const revs = parseGooglePlayReviewsRpc(rpcRaw);
  assert.equal(revs.length, 1);
  assert.equal(revs[0].rating, 1);
  assert.equal(revs[0].author, "Alice");
  assert.equal(revs[0].version, "2.3.1");
});

test("Dual-store (platform='both') battlecard merges iOS + Google Play competitors and pain clusters", async () => {
  const card = await generateBattlecard({
    keywords: ["habit tracker", "daily routine"],
    country: "us",
    platform: "both",
    offline: true,
  });
  assert.equal(card.matrix.platform, "both");
  assert.ok(card.matrix.platformBreakdown.ios >= 5);
  assert.ok(card.matrix.platformBreakdown.android >= 2);
  assert.match(card.markdown, /iOS App Store \+ Google Play/);
  assert.match(card.markdown, /\| Android \|/);
  assert.match(card.markdown, /\| iOS \|/);
  assert.ok(card.agentSummary.topPainClusters.length >= 2);
});

test("Cloudflare Worker remote MCP handles tools/list (annotations), free probe, OPC1/Creem auth & webhook HMAC", async () => {
  const workerMod = await import("../worker/index.mjs");
  const worker = workerMod.default;
  const { spkiB64, signToken } = createTestKeyPairAndSigner();
  const validOpc1 = signToken({
    v: 1,
    p: "store-radar-mcp",
    e: "pro@example.com",
    plan: "lifetime",
    iat: Math.floor(Date.now() / 1000),
    exp: 0,
  });
  const wildcardOpc1 = signToken({
    v: 1,
    p: "*",
    e: "all-access@example.com",
    plan: "all-access",
    iat: Math.floor(Date.now() / 1000),
    exp: 0,
  });
  const tamperedOpc1 = `${validOpc1.slice(0, -4)}AAAA`;

  // 1. Health check
  const healthRes = await worker.fetch(new Request("https://radar.example.workers.dev/health"), {});
  assert.equal(healthRes.status, 200);
  const healthJson = await healthRes.json();
  assert.equal(healthJson.version, "2.2.0");

  // 2. MCP tools/list includes 2026 safety annotations
  const listReq = new Request("https://radar.example.workers.dev/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
  });
  const listJson = await (await worker.fetch(listReq, {})).json();
  assert.equal(listJson.result.tools.length, 3);
  assert.equal(listJson.result.tools[0].annotations.readOnlyHint, true);
  assert.equal(listJson.result.tools[0].annotations.destructiveHint, false);

  // 3. Unauthenticated MCP `probe_dual_store` returns Free Teaser (3 apps max, full reviews stripped)
  const probeReq = new Request("https://radar.example.workers.dev/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: {
        name: "probe_dual_store",
        arguments: { keyword: "habit tracker", country: "us", platform: "both", limit: 6, use_fixture: true },
      },
    }),
  });
  const probeJson = await (await worker.fetch(probeReq, {})).json();
  assert.equal(probeJson.result.isError, false);
  const probeData = JSON.parse(probeJson.result.content[0].text);
  assert.equal(probeData.tier, "free_teaser");
  assert.equal(probeData.competitors.length, 3);
  assert.equal(probeData.competitors[0].negativeReviews, undefined);
  assert.ok(probeData.totalDiscovered >= 4);
  assert.ok(probeData.platformBreakdown.ios > 0 && probeData.platformBreakdown.android > 0);

  // 4. Unauthenticated MCP `generate_commercial_battlecard` returns Free Teaser with Opportunity Score & locked IAP
  const freeBattlecardReq = new Request("https://radar.example.workers.dev/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "generate_commercial_battlecard",
        arguments: { keywords: ["habit tracker"], platform: "both", use_fixture: true },
      },
    }),
  });
  const freeBattlecardJson = await (await worker.fetch(freeBattlecardReq, {})).json();
  assert.equal(freeBattlecardJson.result.isError, false);
  assert.match(freeBattlecardJson.result.content[0].text, /FREE TEASER/);
  assert.match(freeBattlecardJson.result.content[0].text, /PRO LOCKED/);
  const freeBattleSummary = JSON.parse(freeBattlecardJson.result.content[1].text);
  assert.equal(freeBattleSummary.tier, "free_teaser");
  assert.ok(freeBattleSummary.opportunityScore >= 50);

  // 5. Tampered Bearer key on REST `/api/v1/battlecard` stays locked in `free_teaser`
  const restTampered = await (
    await worker.fetch(
      new Request("https://radar.example.workers.dev/api/v1/battlecard", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${tamperedOpc1}` },
        body: JSON.stringify({ keywords: ["habit tracker"], platform: "both", use_fixture: true }),
      }),
      { STORE_RADAR_PUBLIC_KEY_SPKI: spkiB64 },
    )
  ).json();
  assert.equal(restTampered.tier, "free_teaser");
  assert.equal(restTampered.reason, "BAD_SIGNATURE");
  assert.match(restTampered.data.markdown, /FREE TEASER/);

  // 6. Pro MCP tool succeeds with Authorization Bearer single-product OPC1 token
  const proReq = new Request("https://radar.example.workers.dev/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${validOpc1}`,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: {
        name: "generate_commercial_battlecard",
        arguments: { keywords: ["habit tracker"], platform: "both", use_fixture: true },
      },
    }),
  });
  const proJson = await (
    await worker.fetch(proReq, { STORE_RADAR_PUBLIC_KEY_SPKI: spkiB64 })
  ).json();
  assert.equal(proJson.result.isError, false);
  assert.match(proJson.result.content[0].text, /# Store Radar Commercial Battlecard:/);
  assert.doesNotMatch(proJson.result.content[0].text, /FREE TEASER/);
  assert.equal(JSON.parse(proJson.result.content[1].text).tier, "pro");

  // 7. REST `/api/v1/probe`, `/api/v1/compare`, and `/api/v1/battlecard` unlock with wildcard "*" OPC1 token
  for (const endpoint of ["/api/v1/probe", "/api/v1/compare", "/api/v1/battlecard"]) {
    const bodyPayload =
      endpoint === "/api/v1/probe"
        ? { keyword: "habit tracker", platform: "both", use_fixture: true }
        : { keywords: ["habit tracker"], platform: "both", use_fixture: true };
    const res = await (
      await worker.fetch(
        new Request(`https://radar.example.workers.dev${endpoint}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${wildcardOpc1}` },
          body: JSON.stringify(bodyPayload),
        }),
        { STORE_RADAR_PUBLIC_KEY_SPKI: spkiB64 },
      )
    ).json();
    assert.equal(res.ok, true);
    assert.equal(res.tier, "pro");
  }

  // 6. Creem webhook HMAC-SHA256 verification + real WebCrypto Ed25519 OPC1. issuance + /checkout/license lookup
  const secret = "whsec_test_secret_123";
  const { publicKey: whPub, privateKey: whPriv } = crypto.generateKeyPairSync("ed25519");
  const whSpkiB64 = whPub.export({ format: "der", type: "spki" }).toString("base64");
  const whPrivPem = whPriv.export({ format: "pem", type: "pkcs8" }).toString();

  const rawPayload = JSON.stringify({
    id: "evt_creem_1001",
    eventType: "checkout.completed",
    object: {
      id: "chk_live_abc123",
      order: { id: "ord_live_999" },
      product: { name: "Store Radar Pro Lifetime" },
      customer: { email: "buyer@indie.dev" },
    },
  });
  const validSig = crypto.createHmac("sha256", secret).update(rawPayload).digest("hex");
  const workerEnv = {
    CREEM_WEBHOOK_SECRET: secret,
    LICENSE_ED25519_PRIVATE_PEM: whPrivPem,
    STORE_RADAR_PUBLIC_KEY_SPKI: whSpkiB64,
  };

  const okHook = await worker.fetch(
    new Request("https://radar.example.workers.dev/webhooks/creem", {
      method: "POST",
      headers: { "Content-Type": "application/json", "creem-signature": validSig },
      body: rawPayload,
    }),
    workerEnv,
  );
  assert.equal(okHook.status, 200);
  const hookJson = await okHook.json();
  assert.equal(hookJson.issued, true);
  assert.match(hookJson.license_key, /^OPC1\./);
  assert.equal(verifyLicense(hookJson.license_key, "store-radar-mcp", whSpkiB64).valid, true);

  // Query /checkout/license?checkout_id=chk_live_abc123 returns the exact minted OPC1. key
  const claimRes = await worker.fetch(
    new Request("https://radar.example.workers.dev/checkout/license?checkout_id=chk_live_abc123"),
    workerEnv,
  );
  assert.equal(claimRes.status, 200);
  const claimJson = await claimRes.json();
  assert.equal(claimJson.found, true);
  assert.equal(claimJson.license_key, hookJson.license_key);
  assert.equal(claimJson.email, "buyer@indie.dev");

  // Unknown checkout_id returns 404
  const missingClaim = await worker.fetch(
    new Request("https://radar.example.workers.dev/checkout/license?checkout_id=chk_nonexistent"),
    workerEnv,
  );
  assert.equal(missingClaim.status, 404);

  const badHook = await worker.fetch(
    new Request("https://radar.example.workers.dev/webhooks/creem", {
      method: "POST",
      headers: { "Content-Type": "application/json", "creem-signature": "deadbeef" },
      body: rawPayload,
    }),
    workerEnv,
  );
  assert.equal(badHook.status, 401);

  // 7. Creem `subscription.trialing` issues 4-day OPC1. key & Agency All-Access issues wildcard `p: "*"`
  const trialPayload = JSON.stringify({
    id: "evt_trial_2002",
    eventType: "subscription.trialing",
    object: {
      id: "chk_trial_456",
      order: { id: "ord_trial_456" },
      product: { name: "Store Radar 3-Day Sprint Trial ($7 -> $29/mo)" },
      customer: { email: "trialer@indie.dev" },
    },
  });
  const trialSig = crypto.createHmac("sha256", secret).update(trialPayload).digest("hex");
  const trialRes = await (
    await worker.fetch(
      new Request("https://radar.example.workers.dev/webhooks/creem", {
        method: "POST",
        headers: { "Content-Type": "application/json", "creem-signature": trialSig },
        body: trialPayload,
      }),
      workerEnv,
    )
  ).json();
  assert.equal(trialRes.issued, true);
  assert.equal(trialRes.plan, "trial");
  const verifiedTrial = verifyLicense(trialRes.license_key, "store-radar-mcp", whSpkiB64);
  assert.equal(verifiedTrial.valid, true);
  assert.ok(verifiedTrial.payload.exp > verifiedTrial.payload.iat);

  const agencyPayload = JSON.stringify({
    id: "evt_agency_3003",
    eventType: "checkout.completed",
    object: {
      id: "chk_agency_789",
      order: { id: "ord_agency_789" },
      product: { name: "Agency All-Access Pass + White-Label" },
      customer: { email: "founder@studio.dev" },
    },
  });
  const agencySig = crypto.createHmac("sha256", secret).update(agencyPayload).digest("hex");
  const agencyRes = await (
    await worker.fetch(
      new Request("https://radar.example.workers.dev/webhooks/creem", {
        method: "POST",
        headers: { "Content-Type": "application/json", "creem-signature": agencySig },
        body: agencyPayload,
      }),
      workerEnv,
    )
  ).json();
  assert.equal(agencyRes.issued, true);
  assert.equal(agencyRes.product, "*");
  assert.equal(agencyRes.plan, "all-access");
  assert.equal(verifyLicense(agencyRes.license_key, "store-radar-mcp", whSpkiB64).valid, true);
  assert.equal(verifyLicense(agencyRes.license_key, "stylepeek", whSpkiB64).valid, true);

  // 8. StylePeek Pro & GEO Doctor Pro webhooks mint dedicated product-scoped OPC1. keys
  for (const [slug, prodName, chkId] of [
    ["stylepeek", "StylePeek Pro — Launch Lifetime Buyout", "chk_sp_101"],
    ["geo-doctor", "GEO Doctor Pro — Brand Pro Lifetime", "chk_geo_202"],
  ]) {
    const pBody = JSON.stringify({
      id: `evt_${chkId}`,
      eventType: "checkout.completed",
      object: {
        id: chkId,
        order: { id: `ord_${chkId}` },
        product: { name: prodName },
        customer: { email: `buyer@${slug}.dev` },
      },
    });
    const pSig = crypto.createHmac("sha256", secret).update(pBody).digest("hex");
    const pJson = await (
      await worker.fetch(
        new Request("https://radar.example.workers.dev/webhooks/creem", {
          method: "POST",
          headers: { "Content-Type": "application/json", "creem-signature": pSig },
          body: pBody,
        }),
        workerEnv,
      )
    ).json();
    assert.equal(pJson.issued, true);
    assert.equal(pJson.product, slug);
    assert.equal(verifyLicense(pJson.license_key, slug, whSpkiB64).valid, true);
  }

  // 9. Regression tests for Showstopper A (unexpanded string product ID in GET /v1/checkouts)
  //    and Showstopper B (Day-1 subscription.trialing -> Day-4 subscription.paid upgrading sub_... to 35-day monthly)
  const fallbackEnv = {
    ...workerEnv,
    CREEM_API_KEY: "creem_test_key",
    CREEM_FETCHER: async () =>
      new Response(
        JSON.stringify({
          id: "ch_unexpanded_sp_99",
          status: "completed",
          product: "prod_endoEZgiSIJtztuKG5ObL", // unexpanded string ID!
          order: { id: "ord_unexpanded_sp_99", status: "paid", product: "prod_endoEZgiSIJtztuKG5ObL" },
          customer: { email: "fast-redirect@stylepeek.dev" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
  };
  const fbRes = await (
    await worker.fetch(
      new Request("https://radar.example.workers.dev/checkout/license?checkout_id=ch_unexpanded_sp_99"),
      fallbackEnv,
    )
  ).json();
  assert.equal(fbRes.found, true);
  assert.equal(fbRes.product, "stylepeek");
  assert.equal(fbRes.plan, "lifetime");
  assert.equal(verifyLicense(fbRes.license_key, "stylepeek", whSpkiB64).valid, true);

  // Day 1: subscription.trialing on sub_sprint_001 -> 4-day trial
  const subDay1 = JSON.stringify({
    id: "evt_sub_day1",
    eventType: "subscription.trialing",
    object: {
      id: "sub_sprint_001",
      product: { id: "prod_2Yyxq1YOvF16BdMq13RriL", name: "Store Radar Pro — 3-Day Sprint Trial", billing_period: "every-month" },
      customer: { email: "sub@indie.dev" },
    },
  });
  const subDay1Json = await (
    await worker.fetch(
      new Request("https://radar.example.workers.dev/webhooks/creem", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "creem-signature": crypto.createHmac("sha256", secret).update(subDay1).digest("hex"),
        },
        body: subDay1,
      }),
      workerEnv,
    )
  ).json();
  assert.equal(subDay1Json.plan, "trial");

  // Day 4: subscription.paid on same sub_sprint_001 -> must upgrade to 35-day monthly token (NOT return cached 4-day trial!)
  const subDay4 = JSON.stringify({
    id: "evt_sub_day4",
    eventType: "subscription.paid",
    object: {
      id: "sub_sprint_001",
      product: { id: "prod_2Yyxq1YOvF16BdMq13RriL", name: "Store Radar Pro — 3-Day Sprint Trial", billing_period: "every-month" },
      last_transaction: { id: "tx_day4_paid", order: "ord_day4_paid" },
      customer: { email: "sub@indie.dev" },
    },
  });
  const subDay4Json = await (
    await worker.fetch(
      new Request("https://radar.example.workers.dev/webhooks/creem", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "creem-signature": crypto.createHmac("sha256", secret).update(subDay4).digest("hex"),
        },
        body: subDay4,
      }),
      workerEnv,
    )
  ).json();
  assert.equal(subDay4Json.issued, true);
  assert.equal(subDay4Json.plan, "monthly");
  const vDay4 = verifyLicense(subDay4Json.license_key, "store-radar-mcp", whSpkiB64);
  assert.equal(vDay4.valid, true);
  assert.ok(vDay4.payload.exp - vDay4.payload.iat >= 30 * 86400);
});
