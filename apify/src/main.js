/**
 * Apify Actor entrypoint for Store Radar Pro v2.0 (Pay-Per-Event + MCP Ready).
 *
 * Events billed via `Actor.charge()`:
 *   - `competitor-analyzed` ($0.005 / unique app enriched with live pricing, IAP tiers & 1-3★ reviews)
 *   - `battlecard-generated` ($0.04 / full cross-platform commercial battlecard + pain clustering report)
 */

import { Actor, log } from "apify";
import { probeKeyword, compareMatrix, generateBattlecard } from "./engine/radar.mjs";

async function safeCharge(eventName, count = 1) {
  if (!count || count <= 0) return { chargedCount: 0, eventChargeLimitReached: false };
  try {
    const res = await Actor.charge({ eventName, count });
    return res || { chargedCount: count, eventChargeLimitReached: false };
  } catch (err) {
    log.info(`PPE charge skipped (${eventName} x${count}): ${err?.message || err}`);
    return { chargedCount: 0, eventChargeLimitReached: false };
  }
}

function formatDatasetRow(app, extra = {}) {
  const firstNeg = Array.isArray(app.negativeReviews) && app.negativeReviews[0] ? app.negativeReviews[0] : null;
  const topComplaint = firstNeg
    ? `[${firstNeg.rating}★] ${firstNeg.title ? `${firstNeg.title}: ` : ""}${String(firstNeg.content || "").slice(0, 140)}`
    : "";

  return {
    platform: String(app.platform || "ios"),
    storeId: String(app.storeId || app.trackId || ""),
    name: String(app.name || ""),
    developer: String(app.developer || ""),
    formattedPrice: String(app.formattedPrice || "Free"),
    monetizationModel: String(app.monetizationModel || ""),
    iapRange: String(app.iapRange || "N/A"),
    iapSummary: app.iapSummary || { count: 0, items: [] },
    rating: Number(app.rating || 0),
    ratingCount: Number(app.ratingCount || 0),
    installs: String(app.installs || (app.platform === "ios" ? "iOS App Store" : "N/A")),
    vulnerabilityScore: Number(app.vulnerabilityScore || 0),
    negativeReviewCountSampled: Number(app.negativeReviewCountSampled || 0),
    topComplaint,
    negativeReviews: Array.isArray(app.negativeReviews) ? app.negativeReviews : [],
    matchedKeywords: Array.isArray(app.matchedKeywords) ? app.matchedKeywords : [],
    url: String(app.url || ""),
    ...extra,
  };
}

await Actor.init();

try {
  const input = (await Actor.getInput()) || {};
  const mode = String(input.mode || "battlecard").toLowerCase();
  const rawKeywords = Array.isArray(input.keywords)
    ? input.keywords.map((s) => String(s).trim()).filter(Boolean)
    : String(input.keywords || "teleprompter")
        .split(/[,，\n]/)
        .map((s) => s.trim())
        .filter(Boolean);

  if (rawKeywords.length === 0) {
    throw new Error("Input `keywords` must contain at least one search keyword.");
  }

  const platform = String(input.platform || "both").toLowerCase();
  const country = String(input.country || "us").toLowerCase();
  const limitPerKeyword = Math.min(Math.max(Number(input.limitPerKeyword || 5), 1), 10);
  const maxReviewsPerApp = Math.min(Math.max(Number(input.maxReviewsPerApp || 6), 1), 15);
  const includeIap = input.includeIap !== false;
  const offline = Boolean(input.useFixture);

  log.info("Starting Store Radar Dual-Store Intelligence", {
    mode,
    keywords: rawKeywords,
    platform,
    country,
    limitPerKeyword,
    includeIap,
  });

  if (mode === "probe") {
    const probe = await probeKeyword({
      keyword: rawKeywords[0],
      country,
      platform,
      limit: limitPerKeyword,
      maxReviewsPerApp,
      includeIap,
      offline,
    });

    const chargeRes = await safeCharge("competitor-analyzed", probe.competitors.length);
    const itemsToPush = probe.competitors.map((app) => formatDatasetRow(app));

    if (itemsToPush.length > 0) {
      await Actor.pushData(itemsToPush);
    }
    await Actor.setValue("OUTPUT", {
      mode: "probe",
      ...probe,
      ppeCharge: chargeRes,
    });
    log.info(`Completed probe: ${itemsToPush.length} competitors pushed.`, {
      breakdown: probe.platformBreakdown,
      warnings: probe.warnings || [],
    });
  } else if (mode === "compare") {
    const matrix = await compareMatrix({
      keywords: rawKeywords,
      country,
      platform,
      limitPerKeyword,
      maxReviewsPerApp,
      includeIap,
      offline,
    });

    const chargeRes = await safeCharge("competitor-analyzed", matrix.competitors.length);
    const itemsToPush = matrix.competitors.map((app) => formatDatasetRow(app));

    if (itemsToPush.length > 0) {
      await Actor.pushData(itemsToPush);
    }
    await Actor.setValue("OUTPUT", {
      mode: "compare",
      country: matrix.country,
      platform: matrix.platform,
      keywords: matrix.keywords,
      platformBreakdown: matrix.platformBreakdown,
      marketMetrics: matrix.marketMetrics,
      painClustering: matrix.painClustering,
      warnings: matrix.warnings || [],
      ppeCharge: chargeRes,
    });
    log.info(`Completed compare matrix: ${itemsToPush.length} deduplicated competitors pushed.`, {
      breakdown: matrix.platformBreakdown,
      warnings: matrix.warnings || [],
    });
  } else {
    const card = await generateBattlecard({
      keywords: rawKeywords,
      country,
      platform,
      limitPerKeyword,
      maxReviewsPerApp,
      includeIap,
      offline,
    });

    const compCharge = await safeCharge("competitor-analyzed", card.matrix.competitors.length);
    const cardCharge = await safeCharge("battlecard-generated", 1);

    const itemsToPush = card.matrix.competitors.map((app) =>
      formatDatasetRow(app, {
        opportunityScore: card.opportunityScore,
        verdict: card.verdict,
      }),
    );

    if (itemsToPush.length > 0) {
      await Actor.pushData(itemsToPush);
    }
    await Actor.setValue("BATTLECARD.md", card.markdown, { contentType: "text/markdown; charset=utf-8" });
    await Actor.setValue("OUTPUT", {
      mode: "battlecard",
      ...card.agentSummary,
      marketMetrics: card.matrix.marketMetrics,
      painClustering: card.matrix.painClustering,
      warnings: card.matrix.warnings || [],
      ppeCharges: { competitors: compCharge, battlecard: cardCharge },
    });
    log.info(`Completed Commercial Battlecard: score=${card.opportunityScore}/100 (${card.verdict})`, {
      competitors: itemsToPush.length,
      breakdown: card.matrix.platformBreakdown,
      warnings: card.matrix.warnings || [],
    });
  }

  await Actor.exit();
} catch (err) {
  log.error("Store Radar Actor failed", { message: err?.message, stack: err?.stack });
  await Actor.fail(err?.message || String(err));
}
