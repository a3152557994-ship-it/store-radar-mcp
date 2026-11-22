/**
 * Store Radar Core Engine v2.0 (Dual-Store iOS App Store + Google Play):
 * 1. Real-time Apple iTunes Search API + Apple App Store IAP tier extractor + Customer Reviews RSS JSON
 * 2. Real-time Google Play Store Search + App Details (Installs + IAP Range) + Star-Filtered 1-3★ Reviews RPC
 * 3. Bilingual (EN + ZH) 1-3 star pain-point clustering & verbatim quote extraction
 * 4. Multi-keyword deduplicated cross-platform pricing/vulnerability matrix
 * 5. Actionable Markdown Commercial Battlecard + compact AI Agent summary
 *
 * Zero external dependencies — runs identically in Node.js >=20, Apify Actors, and Cloudflare Workers.
 */

import { getOfflineSearchApps, getOfflineNegativeReviews } from "./fixtures.mjs";
import { fetchAppleAppPageMeta, summarizeIapTiers } from "./apple-iap.mjs";
import { fetchGooglePlaySearchApps, fetchGooglePlayNegativeReviews } from "./google-play.mjs";

export const PAIN_CATEGORIES = [
  {
    id: "subscription_fatigue",
    labelEn: "Subscription Fatigue & Predatory Paywalls",
    labelZh: "订阅刺客 / 自动扣费 / 定价过高",
    wedgeEn: "Ship a transparent one-time buyout ($9.9–$19) with zero dark-pattern trials.",
    wedgeZh: "用干净透明的「一次性买断制（¥12–¥68）」直接击穿竞品高价年费/周卡痛点。",
    patterns: [
      /subscri(be|ption)/i,
      /auto[- ]?renew/i,
      /paywall/i,
      /overpric(ed|e)/i,
      /overcharg(e|ed)/i,
      /too expensive/i,
      /predatory/i,
      /weekly charge/i,
      /\$\d+\s*\/\s*(mo|yr|wk|year|month|week)/i,
      /money grab/i,
      /rip[- ]?off/i,
      /自动续费/,
      /自动扣费/,
      /扣费/,
      /订阅/,
      /诱导付费/,
      /免费试用/,
      /太贵/,
      /割韭菜/,
      /吃相/,
      /周卡|月卡|年费|会员费/,
      /退钱/,
    ],
  },
  {
    id: "bugs_crashes",
    labelEn: "Crashes, Freezes & Performance Bugs",
    labelZh: "闪退卡死 / 黑屏白屏 / 稳定性崩溃",
    wedgeEn: "Build a lightweight native/local-first engine with instant cold start and zero lag.",
    wedgeZh: "砍掉臃肿后台，用原生轻量架构保障零闪退、秒开与高帧率稳定体验。",
    patterns: [
      /crash(es|ed|ing)?/i,
      /freez(e|es|ing)/i,
      /\bbug(s|gy)?\b/i,
      /\bstuck\b/i,
      /\blag(s|gy|ging)?\b/i,
      /black screen/i,
      /white screen/i,
      /won'?t open/i,
      /broken/i,
      /unusable/i,
      /闪退/,
      /卡死/,
      /卡顿/,
      /黑屏/,
      /白屏/,
      /打不开/,
      /报错/,
      /崩溃/,
      /不滚动|不动/,
    ],
  },
  {
    id: "sync_data_loss",
    labelEn: "Data Loss, Broken Sync & Export Lock-in",
    labelZh: "数据丢失 / 同步失效 / 导出受限",
    wedgeEn: "Store data locally first with instant 1-click CSV/JSON/Markdown export & backup.",
    wedgeZh: "坚持本地优先存储 + 一键无损导出备份（TXT/CSV/JSON），绝不绑架用户资产。",
    patterns: [
      /lost (all |my )?(data|notes|streak|files)/i,
      /wiped/i,
      /delet(ed|es) my/i,
      /\bsync(ing)?\b/i,
      /icloud/i,
      /\bexport\b/i,
      /\bbackup\b/i,
      /乱码/,
      /丢失/,
      /全丢|弄丢/,
      /清空/,
      /同步/,
      /导出/,
      /备份/,
      /找不回/,
    ],
  },
  {
    id: "ads_bloat",
    labelEn: "Intrusive Ads, Popups & Feature Bloat",
    labelZh: "开屏广告 / 弹窗骚扰 / 界面臃肿",
    wedgeEn: "Deliver a clean, single-purpose utility UI with zero ad SDKs or nagging modals.",
    wedgeZh: "零广告 SDK、零开屏弹窗，打开即进入核心工作台。",
    patterns: [
      /\bads\b/i,
      /advertis(ement|ing)/i,
      /pop[- ]?up(s)?/i,
      /\bspam(my)?\b/i,
      /bloat(ed)?/i,
      /cluttered/i,
      /upsell/i,
      /广告/,
      /弹窗/,
      /开屏/,
      /臃肿/,
      /骚扰/,
      /满天飞/,
    ],
  },
  {
    id: "auth_onboarding",
    labelEn: "Forced Account Sign-Up & Privacy Friction",
    labelZh: "强制注册登录 / 手机号隐私索取",
    wedgeEn: "Zero sign-up required — work 100% offline immediately on first launch.",
    wedgeZh: "免注册免登录、零手机号索取，安装即用保护隐私。",
    patterns: [
      /force(d)? (account|login|sign[- ]?up)/i,
      /sign[- ]?up/i,
      /create an account/i,
      /email account/i,
      /privacy/i,
      /tracking people/i,
      /强制登录/,
      /强制手机号/,
      /手机号/,
      /验证码/,
      /不登录/,
      /强制注册/,
    ],
  },
  {
    id: "missing_features_ux",
    labelEn: "Missing Core Workflow & UX Friction",
    labelZh: "关键场景缺失 / 交互反人类",
    wedgeEn: "Nail the exact micro-workflow incumbents neglect (widgets, floating overlay, shortcuts).",
    wedgeZh: "精准补齐头部竞品忽略的高频微场景（如贴顶灵动岛、桌面小组件、快捷指令）。",
    patterns: [
      /missing/i,
      /\bwish it had\b/i,
      /confusing/i,
      /widget(s)?/i,
      /lock screen/i,
      /complicated/i,
      /can't use it over/i,
      /缺少/,
      /不支持/,
      /简陋/,
      /眼神飘|灵动岛|悬浮/,
      /难用/,
      /反人类/,
    ],
  },
];

const STOPWORDS_EN = new Set([
  "the", "and", "for", "that", "this", "with", "have", "from", "they", "just",
  "your", "when", "what", "were", "been", "very", "even", "only", "after", "into",
  "more", "will", "about", "there", "their", "would", "could", "should", "dont",
  "cant", "doesnt", "app", "apps", "use", "used", "using", "like", "really", "also",
]);

function normalizePlatform(raw, defaultPlatform = "ios") {
  const val = String(raw || defaultPlatform).toLowerCase().trim();
  if (val === "both" || val === "all" || val === "dual") return "both";
  if (val === "android" || val === "google_play" || val === "googleplay" || val === "gp") return "android";
  return "ios";
}

function normalizeAppRecord(raw) {
  const price = typeof raw.price === "number" ? raw.price : Number(raw.price || 0);
  const desc = String(raw.description || raw.descriptionSnippet || "");
  const hasSubHint =
    /subscri|auto[- ]?renew|\/mo|\/yr|会员|订阅|自动续费|内购|trial|vip/i.test(desc);
  return {
    platform: "ios",
    storeId: String(raw.trackId),
    trackId: Number(raw.trackId),
    name: String(raw.trackName || raw.name || "Unknown App").trim(),
    bundleId: String(raw.bundleId || ""),
    developer: String(raw.sellerName || raw.developer || ""),
    price,
    formattedPrice: String(raw.formattedPrice || (price === 0 ? "Free" : `$${price}`)),
    currency: String(raw.currency || "USD"),
    monetizationModel:
      price > 0 ? "paid_upfront" : hasSubHint ? "free_with_subscription_or_iap" : "free_or_iap",
    genre: String(raw.primaryGenreName || raw.genre || ""),
    rating: Number(Number(raw.averageUserRating || raw.rating || 0).toFixed(2)),
    ratingCount: Number(raw.userRatingCount || raw.ratingCount || 0),
    installs: null,
    iapRange: null,
    iapSummary: summarizeIapTiers([]),
    version: String(raw.version || ""),
    lastUpdated: String(raw.currentVersionReleaseDate || raw.lastUpdated || "").slice(0, 10),
    url: String(raw.trackViewUrl || raw.url || ""),
    descriptionSnippet: desc.slice(0, 240),
  };
}

const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function parseLocalizedRatingCount(raw) {
  if (typeof raw === "number") return raw;
  const s = String(raw || "").trim().replace(/,/g, "");
  const m = s.match(/^([0-9.]+)\s*(万|K|M)?$/i);
  if (!m) return Number(s) || 0;
  const val = parseFloat(m[1]);
  const unit = (m[2] || "").toUpperCase();
  if (unit === "万") return Math.round(val * 10000);
  if (unit === "K") return Math.round(val * 1000);
  if (unit === "M") return Math.round(val * 1000000);
  return Math.round(val);
}

/**
 * Fallback iOS App Store search via `apps.apple.com/{country}/iphone/search?term=...`
 * (bypasses shared-IP HTTP 429 limits on `itunes.apple.com/search` from serverless edges).
 */
async function fetchAppleWebSearchFallback(keyword, country, limit, fetcher, timeoutMs) {
  const url = `https://apps.apple.com/${encodeURIComponent(country)}/iphone/search?term=${encodeURIComponent(keyword)}`;
  const res = await fetcher(url, {
    headers: {
      "User-Agent": BROWSER_UA,
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": country === "cn" ? "zh-CN,zh;q=0.9,en;q=0.7" : "en-US,en;q=0.9",
    },
    signal: AbortSignal.timeout(timeoutMs || 10000),
  });
  if (!res.ok) throw new Error(`Apple Web Search HTTP ${res.status}`);
  const html = await res.text();
  const s = html.match(/<script[^>]+id=["']serialized-server-data["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!s) return [];
  const data = JSON.parse(s[1]);
  const seen = new Set();
  const apps = [];
  const stack = [data];
  while (stack.length > 0 && apps.length < limit) {
    const node = stack.pop();
    if (!node || typeof node !== "object") continue;
    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i -= 1) stack.push(node[i]);
      continue;
    }
    if (node.adamId && node.title && node.bundleId && !seen.has(String(node.adamId))) {
      seen.add(String(node.adamId));
      const offer = node.offerDisplayProperties || {};
      const hasIap = Boolean(offer.hasInAppPurchases);
      const priceText = String(offer?.titles?.standard || offer?.priceFormatted || "Free");
      const priceNumMatch = priceText.match(/(\d+(?:\.\d+)?)/);
      const price = /free|获取|免费|get/i.test(priceText) ? 0 : priceNumMatch ? Number(priceNumMatch[1]) : 0;
      apps.push(
        normalizeAppRecord({
          trackId: Number(node.adamId),
          trackName: node.title,
          bundleId: node.bundleId,
          sellerName: node.developerName || node.subtitle || "",
          price,
          formattedPrice: price > 0 ? priceText : country === "cn" ? "免费" : "Free",
          currency: country === "cn" ? "CNY" : "USD",
          primaryGenreName: node.genre || "",
          averageUserRating: Number(node.rating || 0),
          userRatingCount: parseLocalizedRatingCount(node.ratingCount),
          trackViewUrl: `https://apps.apple.com/${country}/app/id${node.adamId}`,
          description: `${node.subtitle || ""}${hasIap ? " In-App Purchases available." : ""}`,
        }),
      );
      continue;
    }
    const vals = Object.values(node);
    for (let i = vals.length - 1; i >= 0; i -= 1) {
      if (vals[i] && typeof vals[i] === "object") stack.push(vals[i]);
    }
  }
  return apps;
}

/**
 * Query Apple iTunes Search API for software apps in a given country storefront,
 * automatically falling back to Apple Web Search if iTunes API returns HTTP 429/5xx.
 */
export async function fetchSearchApps(keyword, options = {}) {
  const country = String(options.country || "us").toLowerCase();
  const limit = Math.min(Math.max(Number(options.limit || 5), 1), 25);
  const offline = Boolean(options.offline || globalThis.process?.env?.STORE_RADAR_OFFLINE === "1");
  const fetcher = options.fetcher || globalThis.fetch;

  if (offline) {
    return getOfflineSearchApps(keyword, country, limit).map(normalizeAppRecord);
  }

  const url =
    `https://itunes.apple.com/search?term=${encodeURIComponent(keyword)}` +
    `&country=${encodeURIComponent(country)}&entity=software&limit=${limit}`;

  try {
    const res = await fetcher(url, {
      headers: {
        "User-Agent": BROWSER_UA,
        Accept: "application/json,text/javascript,*/*;q=0.8",
        "Accept-Language": country === "cn" ? "zh-CN,zh;q=0.9,en;q=0.7" : "en-US,en;q=0.9",
      },
      signal: AbortSignal.timeout(options.timeoutMs || 10000),
    });
    if (!res.ok) {
      throw new Error(`iTunes Search HTTP ${res.status}`);
    }
    const text = await res.text();
    const data = JSON.parse(text);
    const results = Array.isArray(data?.results) ? data.results : [];
    return results.slice(0, limit).map(normalizeAppRecord);
  } catch (err) {
    // Fallback to Apple App Store Web Search SSR JSON (immune to iTunes Search 429 on shared cloud IPs)
    try {
      const webApps = await fetchAppleWebSearchFallback(keyword, country, limit, fetcher, options.timeoutMs);
      if (webApps.length > 0) return webApps;
    } catch {
      // Ignore fallback error and handle below
    }
    if (options.fallbackToFixture) {
      return getOfflineSearchApps(keyword, country, limit).map(normalizeAppRecord);
    }
    throw err;
  }
}

/**
 * Query Apple Customer Reviews RSS JSON feed and extract 1-3 star negative reviews.
 */
export async function fetchNegativeReviews(trackId, options = {}) {
  const country = String(options.country || "us").toLowerCase();
  const maxReviews = Math.min(Math.max(Number(options.maxReviews || 10), 1), 50);
  const offline = Boolean(options.offline || globalThis.process?.env?.STORE_RADAR_OFFLINE === "1");
  const fetcher = options.fetcher || globalThis.fetch;

  if (offline) {
    return getOfflineNegativeReviews(trackId, country)
      .slice(0, maxReviews)
      .map((r) => ({ ...r, platform: "ios" }));
  }

  const page = Number(options.page || 1);
  const url = `https://itunes.apple.com/${encodeURIComponent(country)}/rss/customerreviews/page=${page}/id=${encodeURIComponent(trackId)}/sortby=mostrecent/json`;

  try {
    const res = await fetcher(url, {
      headers: {
        "User-Agent": BROWSER_UA,
        Accept: "application/json,text/javascript,*/*;q=0.8",
      },
      signal: AbortSignal.timeout(options.timeoutMs || 10000),
    });
    if (!res.ok) {
      if (res.status === 404) return [];
      throw new Error(`Reviews RSS HTTP ${res.status}`);
    }
    const data = await res.json();
    const rawEntries = data?.feed?.entry;
    if (!rawEntries) return [];
    const entries = Array.isArray(rawEntries) ? rawEntries : [rawEntries];

    const negative = [];
    for (const entry of entries) {
      const ratingStr = entry?.["im:rating"]?.label;
      if (!ratingStr) continue;
      const rating = Number(ratingStr);
      if (Number.isNaN(rating) || rating > 3) continue;

      negative.push({
        platform: "ios",
        rating,
        title: String(entry?.title?.label || "").trim(),
        content: String(entry?.content?.label || "").trim(),
        author: String(entry?.author?.name?.label || "App Store User").trim(),
        version: String(entry?.["im:version"]?.label || "").trim(),
        updated: String(entry?.updated?.label || "").slice(0, 10),
      });
      if (negative.length >= maxReviews) break;
    }
    return negative;
  } catch (err) {
    if (options.fallbackToFixture) {
      return getOfflineNegativeReviews(trackId, country)
        .slice(0, maxReviews)
        .map((r) => ({ ...r, platform: "ios" }));
    }
    return [];
  }
}

/**
 * Extract high-frequency recurring pain tokens (EN words + ZH 2-4 char phrases).
 */
export function extractTopPainTerms(reviews, topN = 10) {
  const counts = new Map();
  const cjkSignalPhrases = [
    "自动续费", "自动扣费", "诱导付费", "免费试用", "订阅", "太贵", "扣费",
    "闪退", "卡死", "卡顿", "黑屏", "白屏", "打不开", "丢失", "同步", "导出",
    "广告", "弹窗", "强制登录", "手机号", "灵动岛", "悬浮窗", "画中画", "小组件",
  ];

  for (const rev of reviews) {
    const text = `${rev.title || ""} ${rev.content || ""}`;
    const seenInReview = new Set();

    const enMatches = text.toLowerCase().match(/[a-z][a-z0-9-]{3,18}/g) || [];
    for (const word of enMatches) {
      if (STOPWORDS_EN.has(word)) continue;
      seenInReview.add(word);
    }

    for (const phrase of cjkSignalPhrases) {
      if (text.includes(phrase)) {
        seenInReview.add(phrase);
      }
    }

    for (const term of seenInReview) {
      counts.set(term, (counts.get(term) || 0) + 1);
    }
  }

  return [...counts.entries()]
    .filter(([, c]) => c >= 1)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, topN)
    .map(([term, mentions]) => ({ term, mentions }));
}

/**
 * Cluster 1-3 star reviews across iOS and Google Play into actionable pain categories.
 */
export function clusterNegativeReviews(reviews) {
  const list = Array.isArray(reviews) ? reviews : [];
  const totalReviews = list.length;
  if (totalReviews === 0) {
    return {
      totalNegativeReviews: 0,
      averageNegativeRating: 0,
      clusters: [],
      topTerms: [],
    };
  }

  const buckets = new Map();
  for (const cat of PAIN_CATEGORIES) {
    buckets.set(cat.id, {
      id: cat.id,
      labelEn: cat.labelEn,
      labelZh: cat.labelZh,
      wedgeEn: cat.wedgeEn,
      wedgeZh: cat.wedgeZh,
      count: 0,
      severityPoints: 0,
      affectedApps: new Set(),
      platforms: new Set(),
      quotes: [],
    });
  }

  let ratingSum = 0;
  for (const rev of list) {
    const rating = Math.min(Math.max(Number(rev.rating || 1), 1), 3);
    ratingSum += rating;
    const severity = 4 - rating; // 1★ = 3 pts, 2★ = 2 pts, 3★ = 1 pt
    const combined = `${rev.title || ""} ${rev.content || ""}`;

    let matchedAny = false;
    for (const cat of PAIN_CATEGORIES) {
      if (cat.patterns.some((re) => re.test(combined))) {
        matchedAny = true;
        const b = buckets.get(cat.id);
        b.count += 1;
        b.severityPoints += severity;
        if (rev.appName) b.affectedApps.add(rev.appName);
        if (rev.platform) b.platforms.add(rev.platform);
        if (b.quotes.length < 4) {
          b.quotes.push({
            rating,
            platform: rev.platform || "ios",
            appName: rev.appName || null,
            title: rev.title || "",
            excerpt: String(rev.content || "").slice(0, 180),
            version: rev.version || "",
          });
        }
      }
    }

    if (!matchedAny) {
      const fallback = buckets.get("missing_features_ux");
      fallback.count += 1;
      fallback.severityPoints += severity;
      if (rev.appName) fallback.affectedApps.add(rev.appName);
      if (rev.platform) fallback.platforms.add(rev.platform);
      if (fallback.quotes.length < 4) {
        fallback.quotes.push({
          rating,
          platform: rev.platform || "ios",
          appName: rev.appName || null,
          title: rev.title || "",
          excerpt: String(rev.content || "").slice(0, 180),
          version: rev.version || "",
        });
      }
    }
  }

  const clusters = [...buckets.values()]
    .filter((b) => b.count > 0)
    .map((b) => ({
      id: b.id,
      labelEn: b.labelEn,
      labelZh: b.labelZh,
      wedgeEn: b.wedgeEn,
      wedgeZh: b.wedgeZh,
      count: b.count,
      sharePercent: Number(((b.count / totalReviews) * 100).toFixed(1)),
      severityScore: b.severityPoints,
      affectedAppCount: b.affectedApps.size,
      affectedApps: [...b.affectedApps],
      platforms: [...b.platforms],
      quotes: b.quotes,
    }))
    .sort((a, b) => b.severityScore - a.severityScore || b.count - a.count);

  return {
    totalNegativeReviews: totalReviews,
    averageNegativeRating: Number((ratingSum / totalReviews).toFixed(2)),
    clusters,
    topTerms: extractTopPainTerms(list, 10),
  };
}

/**
 * Compute an incumbent Vulnerability Score (0-100):
 * High review count proves market demand; lower star rating (<4.3) + subscription/weekly IAP traps + heavy 1-3★ pain = high opportunity.
 */
export function computeVulnerabilityScore(app, negativeReviews = []) {
  const demandScore = Math.min(35, Math.log10(Math.max(app.ratingCount, 1) + 1) * 8.5);
  const ratingGap = app.rating > 0 ? Math.max(0, (4.6 - app.rating) * 25) : 15;
  let subPenalty = app.monetizationModel === "free_with_subscription_or_iap" ? 14 : 4;
  if (app.iapSummary?.hasWeeklySub) subPenalty += 6;
  if (app.containsAds) subPenalty += 4;
  const negSignal = Math.min(20, negativeReviews.length * 3.5);
  return Math.min(99, Math.max(5, Math.round(demandScore + ratingGap + subPenalty + negSignal)));
}

async function fetchStoreAppsForKeyword(keyword, options) {
  const platform = normalizePlatform(options.platform, "ios");
  const limit = options.limit;
  const results = [];
  const warnings = Array.isArray(options.warnings) ? options.warnings : [];

  const tasks = [];
  if (platform === "ios" || platform === "both") {
    tasks.push(
      fetchSearchApps(keyword, {
        country: options.country,
        limit,
        offline: options.offline,
        fallbackToFixture: options.fallbackToFixture,
        fetcher: options.fetcher,
        timeoutMs: options.timeoutMs,
      }).catch((err) => {
        warnings.push(`ios_search_error(${keyword}): ${err?.message || String(err)}`);
        return [];
      }),
    );
  }
  if (platform === "android" || platform === "both") {
    tasks.push(
      fetchGooglePlaySearchApps(keyword, {
        country: options.country,
        limit,
        offline: options.offline,
        fallbackToFixture: options.fallbackToFixture,
        fetcher: options.fetcher,
        timeoutMs: options.timeoutMs,
      }).catch((err) => {
        warnings.push(`android_search_error(${keyword}): ${err?.message || String(err)}`);
        return [];
      }),
    );
  }

  const settled = await Promise.all(tasks);
  for (const list of settled) {
    results.push(...list);
  }
  return results;
}

async function enrichCompetitor(app, options) {
  const isAndroid = app.platform === "android";
  const maxReviews = options.maxReviewsPerApp || 6;

  const reviewsPromise = isAndroid
    ? fetchGooglePlayNegativeReviews(app.storeId, {
        country: options.country,
        maxReviews,
        offline: options.offline,
        fallbackToFixture: options.fallbackToFixture,
        fetcher: options.fetcher,
        timeoutMs: options.timeoutMs,
      })
    : fetchNegativeReviews(app.trackId, {
        country: options.country,
        maxReviews,
        offline: options.offline,
        fallbackToFixture: options.fallbackToFixture,
        fetcher: options.fetcher,
        timeoutMs: options.timeoutMs,
      });

  const pageMetaPromise =
    !isAndroid && options.includeIap && !options.offline
      ? fetchAppleAppPageMeta(app.trackId, {
          country: options.country,
          fetcher: options.fetcher,
          timeoutMs: options.timeoutMs,
        })
      : Promise.resolve({ iapSummary: app.iapSummary || summarizeIapTiers([]), embeddedReviews: [] });

  const [rssReviews, pageMeta] = await Promise.all([reviewsPromise, pageMetaPromise]);
  let negativeReviews = rssReviews;
  if (!isAndroid && negativeReviews.length === 0 && pageMeta.embeddedReviews.length > 0) {
    const lowEmbedded = pageMeta.embeddedReviews.filter((r) => r.rating <= 3);
    negativeReviews = (lowEmbedded.length > 0 ? lowEmbedded : pageMeta.embeddedReviews).slice(0, maxReviews);
  }
  const iapSummary = pageMeta.iapSummary;

  let monetizationModel = app.monetizationModel;
  let iapRange = app.iapRange || iapSummary.priceRange || null;
  if (!isAndroid && iapSummary.count > 0 && app.price === 0) {
    monetizationModel = "free_with_subscription_or_iap";
  }

  const hydrated = {
    ...app,
    monetizationModel,
    iapRange,
    iapSummary,
  };

  return {
    ...hydrated,
    vulnerabilityScore: computeVulnerabilityScore(hydrated, negativeReviews),
    negativeReviewCountSampled: negativeReviews.length,
    negativeReviews,
  };
}

/**
 * Free Tool: `probe_keyword`
 * Fetches top competitors + real IAP pricing + verbatim 1-3★ reviews for a single keyword across iOS, Android, or both.
 */
export async function probeKeyword(params = {}) {
  const keyword = String(params.keyword || "").trim();
  if (!keyword) {
    throw new Error("Parameter `keyword` is required.");
  }
  const country = String(params.country || "us").toLowerCase();
  const platform = normalizePlatform(params.platform, "ios");
  const limit = Math.min(Math.max(Number(params.limit || 5), 1), 10);
  const maxReviewsPerApp = Math.min(Math.max(Number(params.maxReviewsPerApp || 5), 1), 15);
  const offline = Boolean(params.offline || params.use_fixture);
  const includeIap = params.includeIap !== undefined ? Boolean(params.includeIap) : params.include_iap !== false;

  const warnings = [];
  const apps = await fetchStoreAppsForKeyword(keyword, {
    country,
    platform,
    limit,
    offline,
    warnings,
    fallbackToFixture: Boolean(params.fallbackToFixture),
    fetcher: params.fetcher,
    timeoutMs: params.timeoutMs,
  });

  const enriched = await Promise.all(
    apps.map((app) =>
      enrichCompetitor(app, {
        country,
        maxReviewsPerApp,
        offline,
        includeIap,
        fallbackToFixture: Boolean(params.fallbackToFixture),
        fetcher: params.fetcher,
        timeoutMs: params.timeoutMs,
      }),
    ),
  );

  const iosCount = enriched.filter((a) => a.platform === "ios").length;
  const androidCount = enriched.filter((a) => a.platform === "android").length;

  return {
    keyword,
    country,
    platform,
    mode: offline
      ? "offline_fixture"
      : platform === "both"
        ? "live_dual_store_api"
        : platform === "android"
          ? "live_google_play_api"
          : "live_itunes_api",
    competitorCount: enriched.length,
    platformBreakdown: { ios: iosCount, android: androidCount },
    ...(warnings.length > 0 ? { warnings } : {}),
    competitors: enriched,
  };
}

/**
 * Pro Tool: `compare_matrix`
 * Queries multiple keywords across iOS and/or Google Play, deduplicates competitors, analyzes IAP tiers, and clusters all 1-3★ reviews.
 */
export async function compareMatrix(params = {}) {
  const rawKeywords = Array.isArray(params.keywords)
    ? params.keywords.map((s) => String(s).trim()).filter(Boolean)
    : String(params.keywords || "")
        .split(/[,，\n]/)
        .map((s) => s.trim())
        .filter(Boolean);

  if (rawKeywords.length === 0) {
    throw new Error("At least one keyword is required in `keywords`.");
  }

  const country = String(params.country || "us").toLowerCase();
  const platform = normalizePlatform(params.platform, "ios");
  const limitPerKeyword = Math.min(Math.max(Number(params.limitPerKeyword || params.limit_per_keyword || 5), 1), 10);
  const maxReviewsPerApp = Math.min(Math.max(Number(params.maxReviewsPerApp || params.max_reviews_per_app || 8), 1), 15);
  const offline = Boolean(params.offline || params.use_fixture);
  const includeIap = params.includeIap !== undefined ? Boolean(params.includeIap) : params.include_iap !== false;

  const appMap = new Map();
  const warnings = [];
  for (const kw of rawKeywords) {
    const apps = await fetchStoreAppsForKeyword(kw, {
      country,
      platform,
      limit: limitPerKeyword,
      offline,
      warnings,
      fallbackToFixture: Boolean(params.fallbackToFixture),
      fetcher: params.fetcher,
      timeoutMs: params.timeoutMs,
    });

    const rankByPlatform = { ios: 0, android: 0 };
    for (const app of apps) {
      rankByPlatform[app.platform] = (rankByPlatform[app.platform] || 0) + 1;
      const rank = rankByPlatform[app.platform];
      const dedupeKey = `${app.platform}:${app.storeId}`;
      const existing = appMap.get(dedupeKey);
      if (!existing) {
        appMap.set(dedupeKey, {
          ...app,
          matchedKeywords: [kw],
          bestRank: rank,
        });
      } else {
        if (!existing.matchedKeywords.includes(kw)) {
          existing.matchedKeywords.push(kw);
        }
        existing.bestRank = Math.min(existing.bestRank, rank);
      }
    }
  }

  const rawUniqueApps = [...appMap.values()];
  const uniqueApps = await Promise.all(
    rawUniqueApps.map((app) =>
      enrichCompetitor(app, {
        country,
        maxReviewsPerApp,
        offline,
        includeIap,
        fallbackToFixture: Boolean(params.fallbackToFixture),
        fetcher: params.fetcher,
        timeoutMs: params.timeoutMs,
      }),
    ),
  );

  const allNegativeReviews = [];
  for (const app of uniqueApps) {
    for (const r of app.negativeReviews) {
      allNegativeReviews.push({
        ...r,
        platform: app.platform,
        appName: app.name,
        storeId: app.storeId,
        trackId: app.trackId,
      });
    }
  }

  uniqueApps.sort((a, b) => b.vulnerabilityScore - a.vulnerabilityScore || b.ratingCount - a.ratingCount);

  const iosApps = uniqueApps.filter((a) => a.platform === "ios");
  const androidApps = uniqueApps.filter((a) => a.platform === "android");
  const paidApps = uniqueApps.filter((a) => a.price > 0);
  const subApps = uniqueApps.filter((a) => a.monetizationModel === "free_with_subscription_or_iap");
  const avg = (list) =>
    list.length > 0 ? Number((list.reduce((s, a) => s + a.rating, 0) / list.length).toFixed(2)) : 0;

  const avgRating = avg(uniqueApps);
  const totalRatings = uniqueApps.reduce((s, a) => s + a.ratingCount, 0);
  const painSummary = clusterNegativeReviews(allNegativeReviews);

  return {
    country,
    platform,
    keywords: rawKeywords,
    mode: offline
      ? "offline_fixture"
      : platform === "both"
        ? "live_dual_store_api"
        : platform === "android"
          ? "live_google_play_api"
          : "live_itunes_api",
    uniqueCompetitorCount: uniqueApps.length,
    ...(warnings.length > 0 ? { warnings } : {}),
    platformBreakdown: {
      ios: iosApps.length,
      android: androidApps.length,
      iosAverageRating: avg(iosApps),
      androidAverageRating: avg(androidApps),
    },
    marketMetrics: {
      totalUserRatings: totalRatings,
      averageCompetitorRating: avgRating,
      subscriptionHeavyCount: subApps.length,
      paidUpfrontCount: paidApps.length,
      freeCount: uniqueApps.length - paidApps.length,
      appsWithWeeklySubTrap: uniqueApps.filter((a) => a.iapSummary?.hasWeeklySub).length,
      appsWithLifetimeBuyout: uniqueApps.filter((a) => a.iapSummary?.hasLifetimeBuyout).length,
    },
    competitors: uniqueApps,
    painClustering: painSummary,
  };
}

/**
 * Pro Tool: `generate_battlecard`
 * Produces an executive Markdown Commercial Battlecard + compact AI Agent summary.
 */
export async function generateBattlecard(params = {}) {
  const matrix = await compareMatrix(params);
  const isCn = matrix.country === "cn";
  const topClusters = matrix.painClustering.clusters.slice(0, 4);
  const primaryPain = topClusters[0] || null;
  const secondaryPain = topClusters[1] || null;

  const demandPts = Math.min(40, Math.log10(Math.max(matrix.marketMetrics.totalUserRatings, 1) + 1) * 9);
  const ratingWeaknessPts =
    matrix.marketMetrics.averageCompetitorRating > 0
      ? Math.max(5, Math.min(30, (4.5 - matrix.marketMetrics.averageCompetitorRating) * 28))
      : 15;
  const subFatigueCluster = matrix.painClustering.clusters.find((c) => c.id === "subscription_fatigue");
  const subBonusPts = subFatigueCluster ? Math.min(20, subFatigueCluster.sharePercent * 0.45) : 6;
  const painDepthPts = Math.min(10, matrix.painClustering.totalNegativeReviews * 0.8);
  const opportunityScore = Math.min(
    98,
    Math.max(15, Math.round(demandPts + ratingWeaknessPts + subBonusPts + painDepthPts)),
  );

  const verdict =
    opportunityScore >= 72
      ? "STRONG GO (High Demand + Vulnerable Subscription Incumbents)"
      : opportunityScore >= 52
        ? "SELECTIVE GO (Differentiate via Sharp Micro-Workflow Wedge)"
        : "CAUTION (Low Review Volume or Entrenched 4.8★ Incumbents)";

  const buyoutRecommendation = isCn
    ? "免费下载 + 体验沉没成本导出解锁：月卡 ¥3 / 年卡 ¥9.9–¥12 / 永久买断 ¥15–¥28（正面对冲竞品 ¥198/年自动续费差评）"
    : "$9.99 – $19.00 One-Time Buyout (or $2.99/mo + $19.99 Lifetime Pro — direct counter-positioning against $59/yr auto-renew fatigue)";

  const primaryKw = matrix.keywords[0];
  const asoHooks = isCn
    ? [
        `${primaryKw} 纯净版 - 免登录零广告买断制`,
        `极简${primaryKw} - 本地离线防丢稿 & 一键导出`,
      ]
    : [
        `${primaryKw} Pure — Offline, No Subscription`,
        `Clean ${primaryKw}: Local-First & One-Time Unlock`,
      ];

  const platformTitle =
    matrix.platform === "both"
      ? "iOS App Store + Google Play"
      : matrix.platform === "android"
        ? "Google Play"
        : "iOS App Store";

  const lines = [];
  lines.push(
    `# Store Radar Commercial Battlecard: \`${matrix.keywords.join(" / ")}\` (${matrix.country.toUpperCase()} · ${platformTitle})`,
  );
  lines.push("");
  lines.push(`- **Opportunity Score**: **${opportunityScore} / 100** — **${verdict}**`);
  lines.push(
    `- **Unique Competitors Analyzed**: ${matrix.uniqueCompetitorCount} apps (iOS: ${matrix.platformBreakdown.ios}, Android: ${matrix.platformBreakdown.android} · ${matrix.marketMetrics.totalUserRatings.toLocaleString()} total ratings · avg **${matrix.marketMetrics.averageCompetitorRating}★**)`,
  );
  lines.push(
    `- **Sampled 1–3★ Verbatim Complaints**: ${matrix.painClustering.totalNegativeReviews} reviews`,
  );
  lines.push(`- **Recommended Pricing Anchor**: ${buyoutRecommendation}`);
  lines.push("");

  lines.push("## 1. Competitor Pricing & Vulnerability Matrix");
  lines.push("");
  lines.push("| Platform | App Name | Price / Real IAP Tiers | Rating | Reviews / Installs | Vulnerability |");
  lines.push("| :---: | :--- | :--- | :---: | :---: | :---: |");
  for (const app of matrix.competitors.slice(0, 10)) {
    const platBadge = app.platform === "android" ? "Android" : "iOS";
    const iapDetail = app.iapRange
      ? `${app.formattedPrice} · IAP: ${app.iapRange}`
      : app.monetizationModel === "paid_upfront"
        ? `${app.formattedPrice} (Paid)`
        : app.monetizationModel === "free_with_subscription_or_iap"
          ? `${app.formattedPrice} + Sub/IAP`
          : app.formattedPrice;
    const scaleStr = app.installs
      ? `${app.ratingCount.toLocaleString()} (${app.installs})`
      : app.ratingCount.toLocaleString();
    lines.push(
      `| ${platBadge} | **${app.name.replace(/\|/g, "/")}** | ${iapDetail.replace(/\|/g, "/")} | ${app.rating}★ | ${scaleStr} | **${app.vulnerabilityScore}/100** |`,
    );
  }
  lines.push("");

  lines.push("## 2. Clustered 1–3★ Pain Points & Verbatim User Quotes");
  lines.push("");
  if (topClusters.length === 0) {
    lines.push("> No 1–3★ reviews returned in current sample window. Try broadening seed keywords.");
  } else {
    topClusters.forEach((c, idx) => {
      lines.push(`### ${idx + 1}. ${c.labelEn} / ${c.labelZh} (${c.sharePercent}% · ${c.count} mentions)`);
      lines.push(`- **Indie Wedge**: ${isCn ? c.wedgeZh : c.wedgeEn}`);
      for (const q of c.quotes.slice(0, 2)) {
        const platTag = q.platform === "android" ? "Android" : "iOS";
        const appPrefix = q.appName ? `[${platTag} · ${q.appName}] ` : `[${platTag}] `;
        const titlePrefix = q.title ? `"${q.title}" — ` : "";
        lines.push(`- *${q.rating}★ ${appPrefix}${titlePrefix}*"${q.excerpt}"`);
      }
      lines.push("");
    });
  }

  if (matrix.painClustering.topTerms.length > 0) {
    lines.push(
      `**High-Frequency Complaint Signals**: ${matrix.painClustering.topTerms
        .map((t) => `\`${t.term}\` (${t.mentions})`)
        .join(" · ")}`,
    );
    lines.push("");
  }

  lines.push("## 3. Weekend MVP Spec & Go-To-Market Wedge");
  lines.push("");
  lines.push(
    `1. **Core Hero Feature**: Solve **${primaryPain ? (isCn ? primaryPain.labelZh : primaryPain.labelEn) : "core speed & reliability"}** on Day 1 without requiring account registration.`,
  );
  if (secondaryPain) {
    lines.push(
      `2. **Retention Moat**: Address **${isCn ? secondaryPain.labelZh : secondaryPain.labelEn}** (${isCn ? secondaryPain.wedgeZh : secondaryPain.wedgeEn}).`,
    );
  }
  lines.push(`3. **ASO Title Candidates**:`);
  for (const hook of asoHooks) {
    lines.push(`   - \`${hook}\``);
  }

  const agentSummary = {
    opportunityScore,
    verdict,
    platform: matrix.platform,
    country: matrix.country,
    competitorCount: matrix.uniqueCompetitorCount,
    platformBreakdown: matrix.platformBreakdown,
    topPainClusters: topClusters.map((c) => ({
      id: c.id,
      label: c.labelEn,
      sharePercent: c.sharePercent,
      mentions: c.count,
      wedge: c.wedgeEn,
    })),
    buyoutRecommendation,
    asoHooks,
  };

  return {
    opportunityScore,
    verdict,
    buyoutRecommendation,
    asoHooks,
    agentSummary,
    matrix,
    markdown: lines.join("\n"),
  };
}
