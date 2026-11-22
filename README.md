# Store Radar Pro (`store-radar-mcp` v2.0)

> **Dual-Store (Apple App Store + Google Play) Competitor Pricing, Real IAP Tiers & 1–3★ Pain-Point Clustering Engine**
> Available as a **Zero-Dependency Local MCP Server / CLI**, a **Remote Cloudflare Worker MCP Server (Streamable HTTP + Creem Billing)**, and a **Pay-Per-Event Apify Store Actor**.

- **Live Web Playground & Checkout**: [https://a3152557994-ship-it.github.io/store-radar-mcp/](https://a3152557994-ship-it.github.io/store-radar-mcp/)
- **Zero Heavy Dependencies**: Pure Node.js `>=20` / Web Standard ESM (`fetch`, `WebCrypto Ed25519`). No Playwright, no headless browser bloat.
- **Dual-Store Coverage**:
  - **Apple App Store (iOS)**: Live iTunes Search API + Customer Reviews RSS (1–3★) + Live In-App Purchase (`serialized-server-data`) tier extraction (weekly/monthly/yearly/lifetime detection).
  - **Google Play (Android)**: Live Play Store Search + App Details (`application/ld+json`, installs, IAP price range, ads flag) + Star-filtered 1–3★ Reviews RPC (`oCPfdb`).

---

## 3 Ways to Run & Integrate

### 1. Local MCP Server (Cursor / Claude Code / Antigravity)
```json
{
  "mcpServers": {
    "store-radar": {
      "command": "npx",
      "args": ["-y", "github:a3152557994-ship-it/store-radar-mcp"],
      "env": {
        "STORE_RADAR_LICENSE_KEY": ""
      }
    }
  }
}
```

### 2. Direct CLI
```bash
# Free: Dual-store live probe (iOS + Google Play)
node ./bin/store-radar-mcp.mjs probe --country us --platform both --keywords "teleprompter"

# Pro: Cross-platform Markdown Commercial Battlecard
node ./bin/store-radar-mcp.mjs battlecard --country us --platform both --keywords "habit tracker,daily routine" --license <KEY>
```

### 3. Cloud / Store Distributions
- **Apify Store Actor (`apify/`)**: Pay-Per-Event (`$0.005/competitor` + `$0.04/battlecard`), natively callable via Apify MCP (`https://mcp.apify.com`).
- **Cloudflare Worker Remote MCP (`worker/`)**: Streamable HTTP `POST /mcp`, REST `/api/v1/*`, OpenAPI 3.1 `/openapi.json`, and dual **Creem (`creem.io`) + Ed25519 (`OPC1.`)** entitlement verification.

---

## MCP Tools (with 2026 Read-Only Safety Annotations)

| Tool | Tier | Description |
| :--- | :---: | :--- |
| `probe_keyword` / `probe_dual_store` | **Free** | Real-time iOS + Google Play search, real IAP pricing tiers, installs, vulnerability scores, and filtered 1–3★ complaints. |
| `compare_matrix` / `compare_dual_store_matrix` | **Pro** | Multi-keyword cross-platform deduplication, subscription-trap detection, and bilingual 1–3★ pain clustering heatmap. |
| `generate_battlecard` / `generate_commercial_battlecard` | **Pro** | Executive Markdown Commercial Battlecard: 0–100 Opportunity Score, dual-store pricing table, verbatim quotes, buyout anchor, ASO hooks, and token-compact `agentSummary`. |

## Development & Tests

```bash
npm run sync:apify
npm test
```

## License

MIT (Core & Free Probe Engine). Pro analytical workflows gated via Creem License Key or offline Ed25519 `OPC1.` verification.
