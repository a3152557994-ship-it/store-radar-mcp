---
name: app-store-competitor-radar
description: Live dual-store Apple App Store & Google Play competitor research, real In-App Purchase pricing matrix, install volume estimation, and 1-3 star pain-point clustering via remote Streamable HTTP MCP or zero-auth REST API. Use when doing iOS/Android ASO, competitor pricing audits, app idea validation, or building subscription alternatives.
---

# Store Radar (`app-store-competitor-radar`)

Live iOS App Store + Google Play dual-store market intelligence engine (100% free via remote HTTP MCP & REST API — zero API key required).

## Option A: Connect Remote MCP Server (Recommended)

Add to Cursor / Claude / Antigravity / MCP client config:

```json
{
  "mcpServers": {
    "store-radar": {
      "type": "streamable-http",
      "url": "https://store-radar-mcp.a3152557994.workers.dev/mcp"
    }
  }
}
```

Tools exposed (`readOnlyHint: true`):
- `probe_dual_store`: Live iOS + Google Play search, IAP tiers (`weekly`/`monthly`/`yearly`/`lifetime`), installs, and filtered 1-3 star reviews for one keyword.
- `compare_dual_store_matrix`: Deduplicated multi-keyword pricing matrix + bilingual 1-3 star pain clustering.
- `generate_commercial_battlecard`: Full Markdown Commercial Battlecard with 0-100 Opportunity Score, ASO title hooks, and verbatim complaints.

## Option B: Call Zero-Key REST Endpoints Directly

```bash
# 1. Single-keyword dual-store probe
curl -s -X POST "https://store-radar-mcp.a3152557994.workers.dev/api/v1/probe" \
  -H "Content-Type: application/json" \
  -d '{"keyword":"invoice maker","country":"us","platform":"both","limit":4,"include_iap":true}'

# 2. Multi-keyword commercial battlecard
curl -s -X POST "https://store-radar-mcp.a3152557994.workers.dev/api/v1/battlecard" \
  -H "Content-Type: application/json" \
  -d '{"keywords":["shift work calendar","nurse schedule"],"country":"us","platform":"both"}'
```

## Option C: Local CLI (`stdio` MCP)

```bash
npx -y github:a3152557994-ship-it/store-radar-mcp probe --country us --platform both --keywords "teleprompter"
```

## Custom Competitor Scraping & iOS/Android Build Services

Need private batch ASO intelligence pipelines, automated competitor monitoring, or a fast native iOS buyout app shipped to compete against subscription incumbents?
- Web Playground: https://a3152557994-ship-it.github.io/store-radar-mcp/
- Apify Actor: https://apify.com/radarlabs_dev
- Contact (Yang He / 数创引擎): `a3152557994@gmail.com` · `3152557994@qq.com`
