/**
 * Google Play Store zero-dependency live scraper (Search, App Details + IAP Range + Installs,
 * and 1-3★ Star-Filtered Reviews via Google Play public `oCPfdb` batchexecute RPC).
 *
 * Works identically in Node.js >=20, Apify Actors, and Cloudflare Workers without Playwright or proxies.
 */

const DEFAULT_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const COUNTRY_TO_LANG = {
  us: "en",
  gb: "en",
  ca: "en",
  au: "en",
  cn: "zh-CN",
  tw: "zh-TW",
  hk: "zh-HK",
  jp: "ja",
  kr: "ko",
  de: "de",
  fr: "fr",
  es: "es",
  br: "pt-BR",
};

function resolveLang(country, explicitLang) {
  if (explicitLang) return String(explicitLang);
  return COUNTRY_TO_LANG[String(country || "us").toLowerCase()] || "en";
}

const DEFAULT_HEADERS = (lang) => ({
  "User-Agent": DEFAULT_UA,
  "Accept-Language": `${lang},en;q=0.8`,
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  Cookie: "CONSENT=YES+cb; SOCS=CAESHAgBEhJnd3NfMjAyNjAxMDFfMF9SQzIaAmVuIAEaBgiA_MC6Bg",
});

function decodeHtml(str) {
  return String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

/**
 * Deterministic offline Google Play fixtures for testing and air-gapped demos.
 */
export function getOfflineGooglePlayApps(keyword, country = "us", limit = 5) {
  const isCn = String(country || "").toLowerCase() === "cn" || /[\u4e00-\u9fa5]/.test(String(keyword || ""));
  const base = isCn
    ? [
        {
          platform: "android",
          storeId: "com.android.prompter.pro",
          trackId: "com.android.prompter.pro",
          name: "提词大师 Android - 悬浮口播字幕",
          bundleId: "com.android.prompter.pro",
          developer: "PromptFlow Mobile",
          price: 0,
          formattedPrice: "Free",
          currency: "USD",
          monetizationModel: "free_with_subscription_or_iap",
          genre: "VIDEO_PLAYERS",
          rating: 3.7,
          ratingCount: 4120,
          installs: "500K+",
          iapRange: "$4.99 - $69.99 per item",
          iapSummary: {
            count: 2,
            hasWeeklySub: true,
            hasMonthlySub: true,
            hasYearlySub: true,
            hasLifetimeBuyout: false,
            priceRange: "$4.99 - $69.99 per item",
            items: [{ title: "Google Play IAP Range", price: "$4.99 - $69.99 per item", amount: 4.99 }],
          },
          version: "",
          lastUpdated: "2026-10-10",
          url: "https://play.google.com/store/apps/details?id=com.android.prompter.pro",
          descriptionSnippet: "悬浮窗提词助手，支持自动续费VIP会员与AI提词。",
        },
        {
          platform: "android",
          storeId: "com.android.floating.script",
          trackId: "com.android.floating.script",
          name: "悬浮台词板 - 视频录屏提词器",
          bundleId: "com.android.floating.script",
          developer: "CreatorKit Studio",
          price: 0,
          formattedPrice: "Free",
          currency: "USD",
          monetizationModel: "free_with_subscription_or_iap",
          genre: "PRODUCTIVITY",
          rating: 3.9,
          ratingCount: 2380,
          installs: "100K+",
          iapRange: "$2.99 - $39.99 per item",
          iapSummary: {
            count: 1,
            hasWeeklySub: false,
            hasMonthlySub: true,
            hasYearlySub: true,
            hasLifetimeBuyout: false,
            priceRange: "$2.99 - $39.99 per item",
            items: [{ title: "Google Play IAP Range", price: "$2.99 - $39.99 per item", amount: 2.99 }],
          },
          version: "",
          lastUpdated: "2026-09-21",
          url: "https://play.google.com/store/apps/details?id=com.android.floating.script",
          descriptionSnippet: "短视频悬浮台词板，含应用内订阅解锁无水印导出。",
        },
      ]
    : [
        {
          platform: "android",
          storeId: "com.android.streak.routine",
          trackId: "com.android.streak.routine",
          name: "DailyStreak: Habit & Routine Planner",
          bundleId: "com.android.streak.routine",
          developer: "HabitLab Apps",
          price: 0,
          formattedPrice: "Free",
          currency: "USD",
          monetizationModel: "free_with_subscription_or_iap",
          genre: "PRODUCTIVITY",
          rating: 3.8,
          ratingCount: 9420,
          installs: "1M+",
          iapRange: "$4.99 - $59.99 per item",
          iapSummary: {
            count: 1,
            hasWeeklySub: false,
            hasMonthlySub: true,
            hasYearlySub: true,
            hasLifetimeBuyout: false,
            priceRange: "$4.99 - $59.99 per item",
            items: [{ title: "Google Play IAP Range", price: "$4.99 - $59.99 per item", amount: 4.99 }],
          },
          version: "",
          lastUpdated: "2026-10-05",
          url: "https://play.google.com/store/apps/details?id=com.android.streak.routine",
          descriptionSnippet: "Build daily routines and track streaks. Contains ads and in-app subscriptions.",
        },
        {
          platform: "android",
          storeId: "com.android.focus.habitgrid",
          trackId: "com.android.focus.habitgrid",
          name: "HabitFlow - Goal & Checklist Tracker",
          bundleId: "com.android.focus.habitgrid",
          developer: "FlowWorks Inc.",
          price: 0,
          formattedPrice: "Free",
          currency: "USD",
          monetizationModel: "free_with_subscription_or_iap",
          genre: "HEALTH_AND_FITNESS",
          rating: 3.6,
          ratingCount: 3810,
          installs: "500K+",
          iapRange: "$3.99 - $79.99 per item",
          iapSummary: {
            count: 1,
            hasWeeklySub: true,
            hasMonthlySub: true,
            hasYearlySub: true,
            hasLifetimeBuyout: false,
            priceRange: "$3.99 - $79.99 per item",
            items: [{ title: "Google Play IAP Range", price: "$3.99 - $79.99 per item", amount: 3.99 }],
          },
          version: "",
          lastUpdated: "2026-09-18",
          url: "https://play.google.com/store/apps/details?id=com.android.focus.habitgrid",
          descriptionSnippet: "Routine reminders and streak widgets with Pro subscription.",
        },
      ];
  return base.slice(0, limit).map((a) => ({ ...a }));
}

export function getOfflineGooglePlayReviews(appId, country = "us") {
  const isCn = String(country || "").toLowerCase() === "cn" || String(appId || "").includes("prompter");
  if (isCn) {
    return [
      {
        platform: "android",
        rating: 1,
        title: "",
        content: "安卓悬浮窗切到抖音和原相机就直接闪退消失，还要强买69.99美元年费订阅，广告弹窗还多！",
        author: "AndroidCreator01",
        version: "3.4.1",
        updated: "2026-10-18",
      },
      {
        platform: "android",
        rating: 2,
        title: "",
        content: "更新后所有本地台词全部丢失，不支持导出备份，且强制注册登录。",
        author: "VideoOps_K",
        version: "3.4.0",
        updated: "2026-10-09",
      },
    ];
  }
  return [
    {
      platform: "android",
      rating: 1,
      title: "",
      content: "Way too expensive — $59.99/yr auto-renew subscription just to add more than 3 habits, plus full-screen ads.",
      author: "pixel_owner",
      version: "5.2.0",
      updated: "2026-10-16",
    },
    {
      platform: "android",
      rating: 2,
      title: "",
      content: "Android home screen widget freezes constantly and switching phones wiped my entire streak because there is no CSV export.",
      author: "droid_minimalist",
      version: "5.1.8",
      updated: "2026-10-04",
    },
  ];
}

/**
 * Parse Google Play App Details HTML into unified Store Radar competitor structure.
 */
export function parseGooglePlayAppHtml(appId, html, country = "us") {
  const rawHtml = String(html || "");
  const ldMatch = rawHtml.match(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/i);
  let ld = {};
  if (ldMatch) {
    try {
      ld = JSON.parse(ldMatch[1]);
    } catch {
      ld = {};
    }
  }

  const offer = Array.isArray(ld.offers) ? ld.offers[0] || {} : ld.offers || {};
  const price = Number(offer.price || 0);
  const currency = String(offer.priceCurrency || "USD");

  // Extract installs e.g. ["100,000+",100000,162359,"100K+"]
  let installs = "";
  const installsMatch = rawHtml.match(/\["([0-9,]+\+)",\s*\d+,\s*\d+,\s*"([0-9.,]+[KMB]?\+)"\]/);
  if (installsMatch) {
    installs = installsMatch[2] || installsMatch[1];
  } else {
    const simpleInstalls = rawHtml.match(/"([0-9,]+(?:\.[0-9]+)?[KMB]\+)"/);
    if (simpleInstalls) installs = simpleInstalls[1];
  }

  // Extract IAP range e.g. ["$5.99 - $49.99 per item",[0]]
  let iapRange = null;
  const iapMatch = rawHtml.match(
    /\["((?:US\$|HK\$|NT\$|CA\$|A\$|[$¥￥€£₩₹])[^"]{1,45}(?:per item|\/件|每件|por elemento|pro Artikel|par article))"/i,
  );
  if (iapMatch) {
    iapRange = decodeHtml(iapMatch[1]);
  }
  const hasIap = Boolean(iapRange) || /In-app purchases|应用内购买/i.test(rawHtml);
  const hasAds = /Contains ads|包含广告/i.test(rawHtml);

  const ratingVal = Number(ld?.aggregateRating?.ratingValue || 0);
  const ratingCount = Number(ld?.aggregateRating?.ratingCount || 0);
  const desc = decodeHtml(ld.description || "");
  const hasSubHint =
    hasIap || /subscri|auto[- ]?renew|\/mo|\/yr|会员|订阅|自动续费|内购|trial|pro/i.test(desc);

  return {
    platform: "android",
    storeId: appId,
    trackId: appId,
    name: decodeHtml(ld.name || appId).trim(),
    bundleId: appId,
    developer: decodeHtml(ld?.author?.name || "").trim(),
    price: Number.isFinite(price) ? price : 0,
    formattedPrice: price > 0 ? `${currency === "USD" ? "$" : `${currency} `}${price}` : "Free",
    currency,
    monetizationModel:
      price > 0 ? "paid_upfront" : hasSubHint ? "free_with_subscription_or_iap" : "free_or_iap",
    genre: String(ld.applicationCategory || ""),
    rating: Number((Number.isFinite(ratingVal) ? ratingVal : 0).toFixed(2)),
    ratingCount: Number.isFinite(ratingCount) ? ratingCount : 0,
    installs,
    containsAds: hasAds,
    iapRange,
    iapSummary: {
      count: iapRange ? 1 : 0,
      hasWeeklySub: /week|周/i.test(desc),
      hasMonthlySub: /month|月/i.test(desc),
      hasYearlySub: /year|annual|年/i.test(desc),
      hasLifetimeBuyout: /lifetime|one[- ]?time|买断|永久/i.test(desc),
      priceRange: iapRange,
      items: iapRange ? [{ title: "Google Play IAP Range", price: iapRange, amount: null }] : [],
    },
    version: "",
    lastUpdated: "",
    url: `https://play.google.com/store/apps/details?id=${encodeURIComponent(appId)}&gl=${encodeURIComponent(country)}`,
    descriptionSnippet: desc.slice(0, 240),
  };
}

/**
 * Fetch detailed metadata for a single Google Play app package ID.
 */
export async function fetchGooglePlayAppDetails(appId, options = {}) {
  const country = String(options.country || "us").toLowerCase();
  const lang = resolveLang(country, options.lang);
  const fetcher = options.fetcher || globalThis.fetch;
  const timeoutMs = options.timeoutMs || 10000;

  const url = `https://play.google.com/store/apps/details?id=${encodeURIComponent(appId)}&hl=${encodeURIComponent(lang)}&gl=${encodeURIComponent(country)}`;
  const res = await fetcher(url, {
    headers: DEFAULT_HEADERS(lang),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    throw new Error(`Google Play App HTTP ${res.status} (${appId})`);
  }
  const html = await res.text();
  return parseGooglePlayAppHtml(appId, html, country);
}

/**
 * Search Google Play Store for apps matching a keyword and hydrate top N details.
 */
export async function fetchGooglePlaySearchApps(keyword, options = {}) {
  const country = String(options.country || "us").toLowerCase();
  const lang = resolveLang(country, options.lang);
  const limit = Math.min(Math.max(Number(options.limit || 5), 1), 15);
  const offline = Boolean(options.offline || globalThis.process?.env?.STORE_RADAR_OFFLINE === "1");
  const fetcher = options.fetcher || globalThis.fetch;
  const timeoutMs = options.timeoutMs || 10000;

  if (offline) {
    return getOfflineGooglePlayApps(keyword, country, limit);
  }

  const searchUrl =
    `https://play.google.com/store/search?q=${encodeURIComponent(keyword)}` +
    `&c=apps&hl=${encodeURIComponent(lang)}&gl=${encodeURIComponent(country)}`;

  try {
    const res = await fetcher(searchUrl, {
      headers: DEFAULT_HEADERS(lang),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      throw new Error(`Google Play Search HTTP ${res.status}`);
    }
    const html = await res.text();
    const idMatches = [...html.matchAll(/\/store\/apps\/details\?id=([a-zA-Z0-9._]+)/g)].map((m) => m[1]);
    const uniqueIds = [...new Set(idMatches)].slice(0, limit);

    const hydrated = await Promise.all(
      uniqueIds.map(async (id) => {
        try {
          return await fetchGooglePlayAppDetails(id, { country, lang, fetcher, timeoutMs });
        } catch {
          return null;
        }
      }),
    );
    return hydrated.filter(Boolean);
  } catch (err) {
    if (options.fallbackToFixture) {
      return getOfflineGooglePlayApps(keyword, country, limit);
    }
    throw err;
  }
}

/**
 * Parse Google Play `oCPfdb` batchexecute response payload into normalized review records.
 */
export function parseGooglePlayReviewsRpc(rawText) {
  const lines = String(rawText || "")
    .split("\n")
    .filter((l) => l.trim().startsWith("[["));
  if (lines.length === 0) return [];

  const out = [];
  for (const line of lines) {
    try {
      const outer = JSON.parse(line);
      for (const item of outer) {
        if (!Array.isArray(item) || item[0] !== "wrb.fr" || item[1] !== "oCPfdb" || !item[2]) continue;
        const inner = JSON.parse(item[2]);
        const reviews = Array.isArray(inner?.[0]) ? inner[0] : [];
        for (const rev of reviews) {
          if (!Array.isArray(rev)) continue;
          const rating = Number(rev[2]);
          const content = String(rev[4] || "").trim();
          if (!content || Number.isNaN(rating)) continue;
          const tsSec = Number(rev[5]?.[0] || 0);
          const updated = tsSec > 0 ? new Date(tsSec * 1000).toISOString().slice(0, 10) : "";
          out.push({
            platform: "android",
            rating,
            title: "",
            content,
            author: String(rev[1]?.[0] || "Google Play User").trim(),
            version: String(rev[10] || "").trim(),
            updated,
          });
        }
      }
    } catch {
      // Ignore non-JSON frame lines
    }
  }
  return out;
}

/**
 * Fetch live 1-3★ negative reviews for a Google Play app using public `oCPfdb` star-filtered RPC.
 */
export async function fetchGooglePlayNegativeReviews(appId, options = {}) {
  const country = String(options.country || "us").toLowerCase();
  const lang = resolveLang(country, options.lang);
  const maxReviews = Math.min(Math.max(Number(options.maxReviews || 8), 1), 30);
  const offline = Boolean(options.offline || globalThis.process?.env?.STORE_RADAR_OFFLINE === "1");
  const fetcher = options.fetcher || globalThis.fetch;
  const timeoutMs = options.timeoutMs || 10000;

  if (offline) {
    return getOfflineGooglePlayReviews(appId, country).slice(0, maxReviews);
  }

  // Fetch 1-star and 2-star reviews in parallel so even 4.8★ incumbents expose real pain complaints
  const perStarCount = Math.max(4, Math.ceil(maxReviews * 0.7));
  const starBuckets = [1, 2, 3];

  try {
    const batches = await Promise.all(
      starBuckets.map(async (star) => {
        const rpcPayload = JSON.stringify([
          [
            [
              "oCPfdb",
              JSON.stringify([null, [2, 2, [perStarCount], null, [null, star]], [appId, 7]]),
              null,
              "generic",
            ],
          ],
        ]);
        const res = await fetcher(
          `https://play.google.com/_/PlayStoreUi/data/batchexecute?rpcids=oCPfdb&hl=${encodeURIComponent(lang)}&gl=${encodeURIComponent(country)}`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/x-www-form-urlencoded;charset=utf-8",
              "User-Agent": DEFAULT_UA,
            },
            body: `f.req=${encodeURIComponent(rpcPayload)}`,
            signal: AbortSignal.timeout(timeoutMs),
          },
        );
        if (!res.ok) return [];
        const text = await res.text();
        return parseGooglePlayReviewsRpc(text).filter((r) => r.rating >= 1 && r.rating <= 3);
      }),
    );

    const noisePraiseRe = /^(?:good|nice|great|ok|okay|awesome|love it|very good(?: app)?|best(?: app)?|不错|挺好|很好|还可以)[\s!！.。👍👌❤❤️🔥]*$/i;
    const seen = new Set();
    const merged = [];
    // Prioritize 1★, then 2★, then 3★ — skip ultra-short non-complaint praise noise
    for (const batch of batches) {
      for (const rev of batch) {
        const clean = String(rev.content || "").trim();
        if (clean.length < 12 && noisePraiseRe.test(clean)) continue;
        if (clean.length < 6) continue;
        const key = `${rev.author}:${clean.slice(0, 60)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(rev);
        if (merged.length >= maxReviews) return merged;
      }
    }
    return merged;
  } catch {
    if (options.fallbackToFixture) {
      return getOfflineGooglePlayReviews(appId, country).slice(0, maxReviews);
    }
    return [];
  }
}
