---
name: app-store-competitor-radar
description: Live dual-store Apple App Store & Google Play competitor research, real In-App Purchase pricing matrix, install volume estimation, and 1-3 star pain-point clustering via remote Streamable HTTP MCP or REST API. Free Opportunity Teaser without key; unlocks full IAP tiers & verbatim battlecards with an OPC1. key ($7 3-Day Trial, $39 Lifetime 50% OFF, or $129 Agency White-Label).
---

# Store Radar Pro (`app-store-competitor-radar`)

Live iOS App Store + Google Play dual-store market intelligence engine (Free Opportunity Teaser with zero key; **$7 3-Day Sprint Trial -> $29/mo**, **$39 / ¥69 Solo Pro Lifetime `50% OFF`**, or **$129 / ¥299 Agency All-Access + White-Label** `OPC1.` key unlocks full IAP matrices, clustered 1–3★ verbatim quotes, PPP pricing & ASO hooks — saving `$69/yr` vs `$108/yr` Astro ASO).

## Option A: Connect Remote MCP Server (Recommended)

```json
{
  "mcpServers": {
    "store-radar-pro": {
      "type": "streamable-http",
      "url": "https://store-radar-mcp.a3152557994.workers.dev/mcp",
      "headers": {
        "Authorization": "Bearer OPC1.OPTIONAL_PRO_KEY"
      }
    }
  }
}
```

Tools exposed (`readOnlyHint: true`):
- `probe_dual_store`: Live iOS + Google Play probe (`Free Teaser`: Top 3 summaries; `Pro`: full IAP tiers & all 1–3★ reviews).
- `compare_dual_store_matrix`: Deduplicated multi-keyword matrix (`Free Teaser`: Top 2 + #1 cluster; `Pro`: full matrix & clusters).
- `generate_commercial_battlecard`: Dual-store Battlecard (`Free Teaser`: live 0–100 Opportunity Score + #1 cluster; `Pro`: full IAP table, verbatim quotes, PPP pricing & ASO title hooks).

## Option B: REST Endpoints (Teaser or Pro Bearer Key)

```bash
# 1. Free Opportunity Score Teaser (no key required)
curl -s -X POST "https://store-radar-mcp.a3152557994.workers.dev/api/v1/battlecard" \
  -H "Content-Type: application/json" \
  -d '{"keywords":["shift work calendar","nurse schedule"],"country":"us","platform":"both"}'

# 2. Full Pro Battlecard (with OPC1. Pro key)
curl -s -X POST "https://store-radar-mcp.a3152557994.workers.dev/api/v1/battlecard" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer OPC1.YOUR_PRO_KEY" \
  -d '{"keywords":["shift work calendar","nurse schedule"],"country":"us","platform":"both"}'
```

## Option C: Local CLI (`stdio` MCP)

```bash
npx -y github:a3152557994-ship-it/store-radar-mcp activate <OPC1_PRO_KEY>
npx -y github:a3152557994-ship-it/store-radar-mcp battlecard --country us --platform both --keywords "teleprompter"
```

## Pricing & Unlock ($7 Trial · $39 / ¥69 Lifetime 50% OFF · $129 Agency)

- Interactive Web Scanner & Pro Key Unlock: https://a3152557994-ship-it.github.io/store-radar-mcp/
- Overseas Checkout (Creem Live): https://www.creem.io/payment/prod_7jddXN6TgUovCjF2GqmUce
- Direct Support / Custom App Engineering (数创引擎工作室): `a3152557994@gmail.com` · `3152557994@qq.com` · WeChat/QQ `3152557994`
