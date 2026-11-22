/**
 * Apple App Store live In-App Purchase (IAP) pricing tier extractor.
 * Zero external dependencies — works identically in Node.js, Apify Actors, and Cloudflare Workers.
 *
 * Parses the structured `<script id="serialized-server-data">` JSON from `apps.apple.com/{country}/app/id{trackId}`
 * and falls back to HTML `text-pair` extraction when needed.
 */

const CURRENCY_PRICE_RE = /(?:US\$|HK\$|NT\$|CA\$|A\$|S\$|[$¥￥€£₩₹฿₫₱]|USD|CNY|EUR|GBP|JPY)\s*\d[\d,]*(?:\.\d{1,2})?/i;

function decodeHtmlEntities(str) {
  return String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function parseNumericAmount(priceText) {
  const m = String(priceText || "").match(/(\d[\d,]*(?:\.\d{1,2})?)/);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

/**
 * Extract structured IAP items from Apple's `serialized-server-data` JSON payload.
 */
export function parseAppleIapsFromHtml(html) {
  const iaps = [];
  const seen = new Set();

  const pushItem = (title, price) => {
    const cleanTitle = decodeHtmlEntities(String(title || "")).replace(/\s+/g, " ").trim().slice(0, 90);
    const cleanPrice = decodeHtmlEntities(String(price || "")).replace(/\s+/g, " ").trim();
    if (!cleanTitle || !cleanPrice || !CURRENCY_PRICE_RE.test(cleanPrice)) return;
    const key = `${cleanTitle}::${cleanPrice}`;
    if (seen.has(key)) return;
    seen.add(key);
    iaps.push({
      title: cleanTitle,
      price: cleanPrice,
      amount: parseNumericAmount(cleanPrice),
    });
  };

  // Strategy 1: Parse Apple's `serialized-server-data` JSON Annotation -> textPair items
  const serializedMatch = String(html || "").match(
    /<script[^>]+id=["']serialized-server-data["'][^>]*>([\s\S]*?)<\/script>/i,
  );
  if (serializedMatch) {
    try {
      const data = JSON.parse(serializedMatch[1]);
      const stack = [data];
      while (stack.length > 0 && iaps.length < 20) {
        const node = stack.pop();
        if (!node || typeof node !== "object") continue;
        if (Array.isArray(node)) {
          for (let i = node.length - 1; i >= 0; i -= 1) stack.push(node[i]);
          continue;
        }
        if (
          node.$kind === "Annotation" &&
          Array.isArray(node.items) &&
          /in-app|purchase|内购买|アプリ内課金|앱 내 구입|in‑app/i.test(String(node.title || ""))
        ) {
          for (const item of node.items) {
            if (item && item.$kind === "textPair" && item.leadingText && item.trailingText) {
              pushItem(item.leadingText, item.trailingText);
            }
          }
          if (iaps.length > 0) break;
        }
        const vals = Object.values(node);
        for (let i = vals.length - 1; i >= 0; i -= 1) {
          if (vals[i] && typeof vals[i] === "object") stack.push(vals[i]);
        }
      }
    } catch {
      // Fall through to regex extraction
    }
  }

  // Strategy 2: Fallback HTML text-pair spans (legacy / alternate Apple SSR markup)
  if (iaps.length === 0) {
    const pairRe = /text-pair[^>]*>\s*<span[^>]*>([^<]{1,80})<\/span>\s*<span[^>]*>([^<]{1,30})<\/span>/gi;
    let m;
    while ((m = pairRe.exec(String(html || ""))) !== null && iaps.length < 15) {
      pushItem(m[1], m[2]);
    }
  }

  return iaps;
}

/**
 * Summarize IAP pricing signals (subscription vs lifetime buyout, price span).
 */
export function summarizeIapTiers(iaps) {
  const list = Array.isArray(iaps) ? iaps : [];
  if (list.length === 0) {
    return {
      count: 0,
      hasWeeklySub: false,
      hasMonthlySub: false,
      hasYearlySub: false,
      hasLifetimeBuyout: false,
      priceRange: null,
      items: [],
    };
  }

  const joined = list.map((x) => x.title).join(" | ");
  const hasWeeklySub = /week|weekly|周卡|周会员|每周|7\s*days/i.test(joined);
  const hasMonthlySub = /month|monthly|月卡|月会员|连续包月|1\s*个月|每月/i.test(joined);
  const hasYearlySub = /year|annual|yearly|年卡|年会员|1\s*年|每年|连续包年/i.test(joined);
  const hasLifetimeBuyout = /lifetime|forever|permanent|one[- ]?time|buyout|终身|永久|买断/i.test(joined);

  const numericItems = list.filter((x) => typeof x.amount === "number" && x.amount > 0);
  numericItems.sort((a, b) => a.amount - b.amount);
  const priceRange =
    numericItems.length >= 2
      ? `${numericItems[0].price} – ${numericItems[numericItems.length - 1].price}`
      : numericItems.length === 1
        ? numericItems[0].price
        : null;

  return {
    count: list.length,
    hasWeeklySub,
    hasMonthlySub,
    hasYearlySub,
    hasLifetimeBuyout,
    priceRange,
    items: list.slice(0, 10),
  };
}

/**
 * Extract embedded user reviews (`$kind: "Review"`) from Apple's `serialized-server-data` JSON
 * as a zero-rate-limit fallback when iTunes Customer Reviews RSS returns HTTP 429 on cloud edges.
 */
export function parseAppleEmbeddedReviewsFromHtml(html) {
  const reviews = [];
  const seen = new Set();
  const serializedMatch = String(html || "").match(
    /<script[^>]+id=["']serialized-server-data["'][^>]*>([\s\S]*?)<\/script>/i,
  );
  if (!serializedMatch) return reviews;
  try {
    const data = JSON.parse(serializedMatch[1]);
    const stack = [data];
    while (stack.length > 0 && reviews.length < 30) {
      const node = stack.pop();
      if (!node || typeof node !== "object") continue;
      if (Array.isArray(node)) {
        for (let i = node.length - 1; i >= 0; i -= 1) stack.push(node[i]);
        continue;
      }
      if (node.$kind === "Review" && (node.contents || node.title)) {
        const key = String(node.id || `${node.reviewerName}:${node.title}`);
        if (!seen.has(key)) {
          seen.add(key);
          reviews.push({
            platform: "ios",
            rating: Number(node.rating || 3),
            title: String(node.title || "").trim(),
            content: String(node.contents || "").trim(),
            author: String(node.reviewerName || "App Store User").trim(),
            version: "",
            updated: String(node.date || "").slice(0, 10),
          });
        }
        continue;
      }
      const vals = Object.values(node);
      for (let i = vals.length - 1; i >= 0; i -= 1) {
        if (vals[i] && typeof vals[i] === "object") stack.push(vals[i]);
      }
    }
  } catch {
    return reviews;
  }
  return reviews;
}

/**
 * Fetch live Apple App Store webpage and parse both its public In-App Purchases list
 * and any embedded user reviews in a single HTTP request.
 */
export async function fetchAppleAppPageMeta(trackId, options = {}) {
  const country = String(options.country || "us").toLowerCase();
  const fetcher = options.fetcher || globalThis.fetch;
  const timeoutMs = options.timeoutMs || 8000;
  const url = `https://apps.apple.com/${encodeURIComponent(country)}/app/id${encodeURIComponent(trackId)}`;

  const langHeader = country === "cn" ? "zh-CN,zh;q=0.9,en;q=0.7" : "en-US,en;q=0.9";

  try {
    const res = await fetcher(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": langHeader,
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return { iapSummary: summarizeIapTiers([]), embeddedReviews: [] };
    if (res.url && /\/iphone\/today|\/today(?:\?|$)/i.test(res.url)) {
      return { iapSummary: summarizeIapTiers([]), embeddedReviews: [] };
    }
    const html = await res.text();
    const items = parseAppleIapsFromHtml(html);
    const embeddedReviews = parseAppleEmbeddedReviewsFromHtml(html);
    return { iapSummary: summarizeIapTiers(items), embeddedReviews };
  } catch {
    return { iapSummary: summarizeIapTiers([]), embeddedReviews: [] };
  }
}

/**
 * Fetch live Apple App Store webpage and parse its public In-App Purchases list.
 * Never throws on geo-redirect or network blip — returns an empty summary gracefully.
 */
export async function fetchAppleIaps(trackId, options = {}) {
  const meta = await fetchAppleAppPageMeta(trackId, options);
  return meta.iapSummary;
}
