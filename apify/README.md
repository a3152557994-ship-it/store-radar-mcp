# App Store & Google Play Scraper: Reviews, IAP Pricing & Pain Radar (MCP Ready)

> **Stop paying $200–$500/month for Sensor Tower or Appfigures—and stop wasting 3 months building an app in a saturated niche where users have zero reason to switch.**

Dumping thousands of raw reviews into spreadsheets hides the exact moment paying users rage-quit a rival app over surprise subscription traps, crashes, or paywall walls. **Store Radar Dual-Store Intel (v2.2)** scans **Apple App Store (iOS)** and **Google Play (Android)** side-by-side in seconds to expose competitors' real IAP pricing tiers and top 1–3★ churn complaints—delivering a ready-to-act **0–100 Opportunity Score & Commercial Battlecard** for **~$0.09 per 10-competitor niche audit**.

> **High-Volume or Unlimited Agency Access?** Run directly via our Remote Streamable HTTP MCP or web scanner: **$7 3-Day Sprint Trial** (then `$29/mo`), **$39 Solo Pro Lifetime (`50% OFF`)**, or **$129 Agency White-Label** (`Instant Save $170`) at https://a3152557994-ship-it.github.io/store-radar-mcp/.

Designed natively for **indie app founders, ASO/growth marketers, product managers, and autonomous AI Agents (Claude, Cursor, ChatGPT via Apify MCP)**.

---

## Why Store Radar Beats Generic Review Scrapers

| Feature | Generic App/Review Scrapers | Store Radar Dual-Store Intel |
| :--- | :---: | :---: |
| **Dual-Store Side-by-Side (iOS + Google Play)** | Separate actors | **Single run (`platform: "both"`)** |
| **Real IAP Pricing Tiers & Subscription Traps** | Usually missing | **Extracts live Apple IAP tiers + Google Play IAP ranges** |
| **Star-Filtered 1–3★ Verbatim Complaints** | Mixes 5★ spam | **Targets 1–3★ pain points specifically** |
| **Actionable Pain Clustering (6 Core Buckets)** | Raw JSON dump | **Auto-clustered (Subscription Fatigue, Crashes, Sync Loss, Ads, Auth, UX)** |
| **Executive Commercial Battlecard (`BATTLECARD.md`)** | None | **0–100 Opportunity Score + Buyout Pricing Anchor + ASO Hooks** |
| **AI Agent / MCP Token Efficiency** | Bloated payload | **Compact `agentSummary` JSON + structured Markdown** |

---

## Pay-Per-Event Pricing (Transparent & Predictable)

You only pay for actual intelligence delivered — zero monthly subscription lock-in:

| Event | Price | Description |
| :--- | :---: | :--- |
| `competitor-analyzed` | **$0.005 / app** | Enrich each unique iOS or Google Play app with live ratings, real IAP tiers, vulnerability score (0–100), and 1–3★ complaints |
| `battlecard-generated` | **$0.04 / report** | Generate the cross-platform Commercial Battlecard (`BATTLECARD.md`), pain heatmap, pricing anchor, and ASO hooks |

*Example cost:* Analyzing 10 cross-platform competitors across iOS + Google Play and generating a full Commercial Battlecard costs **~$0.09 total**.

---

## Use Directly Inside Claude, Cursor & AI Agents (Apify MCP)

Connect this Actor directly to **Claude Desktop**, **Cursor**, or **Antigravity** via the official [Apify MCP Server](https://mcp.apify.com):

```json
{
  "mcpServers": {
    "apify": {
      "url": "https://mcp.apify.com/?tools=radarlabs_dev/store-radar-apify-actor",
      "headers": {
        "Authorization": "Bearer YOUR_APIFY_TOKEN"
      }
    }
  }
}
```

Then ask your AI assistant:
> *"Run Store Radar on `teleprompter` and `video script` in US across both iOS and Android, tell me where competitors are getting 1-star reviews, and recommend a one-time buyout price."*

---

## Example Input

```json
{
  "mode": "battlecard",
  "keywords": ["teleprompter", "video script prompter"],
  "platform": "both",
  "country": "us",
  "limitPerKeyword": 5,
  "maxReviewsPerApp": 6,
  "includeIap": true
}
```

## Example Output (`OUTPUT` JSON + `BATTLECARD.md`)

- **Dataset (`Competitor Vulnerability & IAP Overview`)**: One clean row per unique iOS/Android competitor with `platform`, `name`, `formattedPrice`, `iapRange`, `iapSummary`, `rating`, `ratingCount`, `installs`, `vulnerabilityScore`, `topComplaint`, and `negativeReviews[]`.
- **Key-Value Store (`BATTLECARD.md`)**: Publication-ready Markdown battlecard comparing iOS vs. Android pricing, top clustered 1–3★ user quotes, anti-subscription buyout anchor, and ASO title hooks.
- **Key-Value Store (`OUTPUT`)**: Compact JSON summary ready for downstream automations (n8n, Make, Zapier, Coze, or custom AI agents).
