# Store Radar Pro (`store-radar-mcp` v2.1)

> **Apple App Store & Google Play Profitable Niche & Weak-Competitor Radar — Save $89/yr vs $108/yr Astro ASO**
> Available as a **Remote Cloudflare Worker MCP Server (Streamable HTTP)**, a **Zero-Dependency Local MCP Server / CLI (`npx`)**, and an **Interactive Web Workbench**.

- **Live Scanner & Pro Unlock**: [https://a3152557994-ship-it.github.io/store-radar-mcp/](https://a3152557994-ship-it.github.io/store-radar-mcp/)
- **Remote MCP Endpoint**: `https://store-radar-mcp.a3152557994.workers.dev/mcp`
- **Pricing ("Free Opportunity Teaser + $19 / ¥49 Lifetime Pro")**:
  - **Free Teaser (`$0`)**: Run unlimited live dual-store scans to reveal the **0–100 Opportunity Score**, Top 2–3 vulnerable competitors, and **#1 pain cluster headline**.
  - **Pro Lifetime (`$19` once / `¥49` CNY · vs `$108/yr` Astro ASO & `$430/yr` Appfigures)**: Pass your Ed25519 `OPC1.` key to unlock full **weekly/monthly/yearly/lifetime IAP price matrices**, all clustered **1–3★ verbatim user complaints**, **5-tier PPP pricing formulas**, and ready-to-copy **ASO title hooks**.
  - **OPC All-Access Pass (`$29` / `¥88`)**: Wildcard `OPC1.` license (`p: "*"`) unlocking Store Radar Pro + all studio developer tools.

---

## Quick Integration

### 1. Connect Remote MCP Server (Cursor / Antigravity / MCP Clients)

Free Teaser works immediately without a key; add `Authorization: Bearer <OPC1_KEY>` to unlock full Pro Battlecards:

```json
{
  "mcpServers": {
    "store-radar-pro": {
      "type": "streamable-http",
      "url": "https://store-radar-mcp.a3152557994.workers.dev/mcp",
      "headers": {
        "Authorization": "Bearer OPC1.YOUR_PRO_KEY_HERE"
      }
    }
  }
}
```

### 2. Local CLI & `stdio` MCP

```bash
# Free Opportunity Teaser check
npx -y github:a3152557994-ship-it/store-radar-mcp battlecard --country us --platform both --keywords "habit tracker,daily routine"

# Activate Pro Lifetime key once
npx -y github:a3152557994-ship-it/store-radar-mcp activate OPC1.YOUR_PRO_KEY_HERE
```

---

## MCP Tools (`readOnlyHint: true`)

| Tool | Free Teaser | Pro Unlock (`$19` / `¥49` Once) |
| :--- | :--- | :--- |
| `probe_keyword` / `probe_dual_store` | Top 3 iOS/Android competitor summaries + 1 complaint excerpt | Full competitor list + live Apple IAP tiers + all filtered 1–3★ reviews |
| `compare_matrix` / `compare_dual_store_matrix` | Top 2 vulnerable competitors + #1 pain cluster headline | Complete deduplicated matrix, weekly-trap detection & all pain clusters |
| `generate_battlecard` / `generate_commercial_battlecard` | Live **0–100 Opportunity Score**, verdict, Top 2 teaser | Full IAP pricing table, verbatim quotes, 5-tier PPP anchor & ASO hooks |

## Get a Pro Key / Custom App Engineering (数创引擎工作室)

- **Overseas Checkout**: [https://creem.io/stores/replyradar](https://creem.io/stores/replyradar)
- **Official Email / Domestic Delivery**: `3152557994@qq.com` · `a3152557994@gmail.com` · WeChat/QQ `3152557994`

## Development & Tests

```bash
npm run sync:apify
npm test
```

## License

MIT
