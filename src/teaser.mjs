/**
 * High-converting "Teaser + Paywall" redaction utilities for Store Radar Pro v2.2.
 * Zero Node-only dependencies — runs identically in Cloudflare Workers, Edge runtimes, and Node >=20.
 */

export const DEFAULT_CHECKOUT_URL = "https://a3152557994-ship-it.github.io/store-radar-mcp/#pricing";

export function selectBalancedTopItems(competitors = [], maxItems = 3) {
  if (!Array.isArray(competitors) || competitors.length <= maxItems) {
    return Array.isArray(competitors) ? competitors : [];
  }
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
 * Redact single-keyword dual-store probe for Free Teaser users:
 * Exposes top 3 competitors + vulnerability score + 1 sample complaint snippet,
 * while stripping full IAP tiers, iapSummary, and remaining 1-3★ reviews.
 */
export function buildProbeTeaser(rawProbe = {}, checkoutUrl = DEFAULT_CHECKOUT_URL) {
  const all = Array.isArray(rawProbe?.competitors) ? rawProbe.competitors : [];
  const selected = selectBalancedTopItems(all, 3);
  const summarized = selected.map((c) => {
    const firstNeg = Array.isArray(c.negativeReviews) && c.negativeReviews[0] ? c.negativeReviews[0] : null;
    const hasIap = Boolean(c.iapRange || c.iapSummary?.priceRange);
    return {
      platform: c.platform,
      storeId: c.storeId,
      name: c.name,
      developer: c.developer,
      formattedPrice: c.formattedPrice,
      monetizationModel: c.monetizationModel,
      iapRange: hasIap ? "🔒 Pro Locked (IAP/Subscription Detected)" : null,
      rating: c.rating,
      ratingCount: c.ratingCount,
      installs: c.installs || null,
      vulnerabilityScore: c.vulnerabilityScore,
      sampleNegativeExcerpt: firstNeg
        ? `${firstNeg.rating}★ ${String(firstNeg.title || firstNeg.content || "").slice(0, 100)}`
        : null,
      url: c.url,
    };
  });

  const iosCount = summarized.filter((a) => a.platform === "ios").length;
  const androidCount = summarized.filter((a) => a.platform === "android").length;
  const truncatedCount = Math.max(0, all.length - summarized.length);

  return {
    keyword: rawProbe.keyword,
    country: rawProbe.country,
    platform: rawProbe.platform,
    mode: rawProbe.mode,
    tier: "free_teaser",
    freeSummaryLimit: 3,
    competitorCount: summarized.length,
    totalDiscovered: all.length,
    truncatedCount,
    platformBreakdown: { ios: iosCount, android: androidCount },
    ...(rawProbe.warnings ? { warnings: rawProbe.warnings } : {}),
    competitors: summarized,
    upgradeUrl: checkoutUrl,
    upgradeHint:
      `Found ${all.length} competitors (${truncatedCount} more hidden). Free Teaser shows top ${summarized.length} summaries only. Choose a plan at ${checkoutUrl}: $7 3-Day Sprint Trial (then $29/mo) · $39 Solo Pro Lifetime (50% OFF, saves $69 vs $108/yr Astro ASO, <$0.39/scan) · $129 Agency All-Access + White-Label (Instant Save $170). Pass OPC1. key via Authorization: Bearer <KEY> or license_key.`,
  };
}

/**
 * Redact multi-keyword matrix for Free Teaser users:
 * Shows top 2 vulnerable competitors & #1 pain cluster headline, locking IAP breakdown & verbatim quotes.
 */
export function buildMatrixTeaser(matrix = {}, checkoutUrl = DEFAULT_CHECKOUT_URL) {
  const allCompetitors = Array.isArray(matrix.competitors) ? matrix.competitors : [];
  const topTwo = selectBalancedTopItems(allCompetitors, 2).map((c) => ({
    platform: c.platform,
    storeId: c.storeId,
    name: c.name,
    rating: c.rating,
    ratingCount: c.ratingCount,
    vulnerabilityScore: c.vulnerabilityScore,
    iapPricing: "🔒 Pro Locked ($7 Trial / $39 Solo Pro)",
  }));

  const allClusters = Array.isArray(matrix.painClustering?.clusters) ? matrix.painClustering.clusters : [];
  const topRaw = allClusters[0];
  const topClusterLabel = topRaw
    ? topRaw.label ||
      (matrix.country === "cn" ? topRaw.labelZh || topRaw.labelEn : topRaw.labelEn || topRaw.labelZh) ||
      topRaw.id
    : null;
  const topCluster = topRaw
    ? [
        {
          id: topRaw.id,
          label: topClusterLabel,
          sharePercent: topRaw.sharePercent,
          count: topRaw.count,
          affectedAppCount: topRaw.affectedAppCount,
          sampleQuotes: ["🔒 Verbatim 1–3★ user quotes locked in Free Teaser"],
        },
      ]
    : [];

  return {
    country: matrix.country,
    platform: matrix.platform,
    keywords: matrix.keywords,
    mode: matrix.mode,
    tier: "free_teaser",
    uniqueCompetitorCount: matrix.uniqueCompetitorCount,
    ...(matrix.warnings ? { warnings: matrix.warnings } : {}),
    platformBreakdown: matrix.platformBreakdown,
    marketMetrics: matrix.marketMetrics,
    competitors: topTwo,
    lockedCompetitorCount: Math.max(0, allCompetitors.length - topTwo.length),
    painClustering: {
      totalNegativeReviews: matrix.painClustering?.totalNegativeReviews || 0,
      clusters: topCluster,
      lockedClusterCount: Math.max(0, allClusters.length - topCluster.length),
    },
    upgradeUrl: checkoutUrl,
    upgradeHint:
      `Free Teaser shows Top 2 competitors & #1 complaint cluster only. Unlock full IAP price tiers, remaining ${Math.max(0, allCompetitors.length - topTwo.length)} competitors & verbatim 1-3★ quotes at ${checkoutUrl} ($7 3-Day Trial · $39 Solo Pro 50% OFF · $129 Agency Instant Save $170). Pass OPC1. key via Authorization: Bearer <KEY> or license_key.`,
  };
}

/**
 * Redact Commercial Battlecard into a persuasive "Free Teaser":
 * Exposes live 0-100 Opportunity Score, verdict, Top 2 competitors, and #1 Pain Cluster headline,
 * while locking exact IAP tiers, verbatim quotes, PPP pricing formula & ASO hooks behind Pro.
 */
export function buildBattlecardTeaser(card = {}, checkoutUrl = DEFAULT_CHECKOUT_URL) {
  const matrix = card.matrix || {};
  const allCompetitors = Array.isArray(matrix.competitors) ? matrix.competitors : [];
  const topTwo = selectBalancedTopItems(allCompetitors, 2);
  const hiddenCount = Math.max(0, allCompetitors.length - topTwo.length);
  const clusters = Array.isArray(matrix.painClustering?.clusters) ? matrix.painClustering.clusters : [];
  const topCluster = clusters[0] || null;
  const keywordsStr = Array.isArray(matrix.keywords) ? matrix.keywords.join(" / ") : String(matrix.keywords || "");
  const platformTitle =
    matrix.platform === "both"
      ? "iOS App Store + Google Play"
      : matrix.platform === "android"
        ? "Google Play"
        : "iOS App Store";

  const lines = [];
  lines.push(
    `# Store Radar Commercial Battlecard (FREE TEASER): \`${keywordsStr}\` (${String(matrix.country || "us").toUpperCase()} · ${platformTitle})`,
  );
  lines.push("");
  lines.push(`- **Opportunity Score**: **${card.opportunityScore} / 100** — **${card.verdict}**`);
  lines.push(
    `- **Unique Competitors Analyzed**: ${matrix.uniqueCompetitorCount || 0} apps (iOS: ${matrix.platformBreakdown?.ios || 0}, Android: ${matrix.platformBreakdown?.android || 0} · ${(matrix.marketMetrics?.totalUserRatings || 0).toLocaleString()} total ratings · avg **${matrix.marketMetrics?.averageCompetitorRating || 0}★**)`,
  );
  lines.push(
    `- **Sampled 1–3★ Verbatim Complaints**: ${matrix.painClustering?.totalNegativeReviews || 0} reviews`,
  );
  lines.push(
    `- **Recommended Pricing Anchor**: 🔒 [PRO LOCKED — Unlock 5-Tier PPP Buyout Pricing Formula & Counter-Subscription Anchor ($39 Lifetime 50% OFF vs $108/yr Astro ASO)]`,
  );
  lines.push("");

  lines.push("## 1. Competitor Pricing & Vulnerability Matrix (Top 2 Teaser)");
  lines.push("");
  lines.push("| Platform | App Name | Price / Real IAP Tiers | Rating | Reviews / Installs | Vulnerability |");
  lines.push("| :---: | :--- | :--- | :---: | :---: | :---: |");
  for (const app of topTwo) {
    const platBadge = app.platform === "android" ? "Android" : "iOS";
    const scaleStr = app.installs
      ? `${app.ratingCount.toLocaleString()} (${app.installs})`
      : (app.ratingCount || 0).toLocaleString();
    lines.push(
      `| ${platBadge} | **${String(app.name || "").replace(/\|/g, "/")}** | 🔒 Pro Locked ($7 Trial / $39 Pro) | ${app.rating}★ | ${scaleStr} | **${app.vulnerabilityScore}/100** |`,
    );
  }
  if (hiddenCount > 0) {
    lines.push(
      `| +${hiddenCount} more | 🔒 **+${hiddenCount} Additional Competitors Redacted** | 🔒 Full IAP Matrix Locked | — | — | 🔒 Unlock Pro |`,
    );
  }
  lines.push("");

  lines.push("## 2. Clustered 1–3★ Pain Points & Verbatim User Quotes");
  lines.push("");
  if (topCluster) {
    const clusterHeadline =
      topCluster.label ||
      (matrix.country === "cn" ? topCluster.labelZh || topCluster.labelEn : topCluster.labelEn || topCluster.labelZh) ||
      topCluster.id;
    lines.push(
      `- **#1 Complaint Cluster**: **${clusterHeadline}** — **${topCluster.sharePercent}%** (${topCluster.count} complaints across ${topCluster.affectedAppCount} apps)`,
    );
  } else {
    lines.push("- **#1 Complaint Cluster**: None detected in sample");
  }
  lines.push(
    `- 🔒 **Clusters #2–#4, Verbatim 1–3★ Quotes & Ready-to-Copy ASO Title Hooks**: 🔒 Unlock Store Radar Pro to reveal all clustered 1–3★ verbatim complaints, exact Weekly/Annual/Lifetime IAP tiers, and ready-to-copy ASO title hooks.`,
  );
  lines.push("");

  lines.push("## 3. Unlock Full Battlecard (3 Plans · Save $69–$170 vs $108/yr Astro ASO)");
  lines.push("");
  lines.push(`- **Checkout & Instant Key**: ${checkoutUrl}`);
  lines.push("- **Plans**: `$7` 3-Day Sprint Trial (auto-renews `$29/mo`) · 🔥 **`$39` Solo Pro Lifetime** (`50% OFF` orig `$79`, `<$0.39/scan` · 国内 `¥69` 限时7折) · **`$129` Agency All-Access + White-Label** (`Instant Save $170` · 国内 `¥299` 直降¥300)");
  lines.push("- **How to Unlock**: Pass your `OPC1.` key via `Authorization: Bearer <OPC1_KEY>` header, `license_key` parameter, or `npx store-radar-mcp activate <OPC1_KEY>`.");

  const agentSummaryTeaser = {
    tier: "free_teaser",
    opportunityScore: card.opportunityScore,
    verdict: card.verdict,
    uniqueCompetitorCount: matrix.uniqueCompetitorCount || 0,
    topPainClusterHeadline: card.agentSummary?.topPainClusters?.[0]?.label || null,
    lockedFields: [
      "exactIapTiers",
      "fullCompetitorTable",
      "verbatimNegativeQuotes",
      "pppPricingAnchor",
      "asoTitleHooks",
    ],
    upgradeUrl: checkoutUrl,
  };

  return {
    tier: "free_teaser",
    opportunityScore: card.opportunityScore,
    verdict: card.verdict,
    markdown: lines.join("\n"),
    agentSummary: agentSummaryTeaser,
    upgradeUrl: checkoutUrl,
  };
}
