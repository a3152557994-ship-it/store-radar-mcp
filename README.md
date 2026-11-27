# Store Radar (`store-radar-mcp` v2.0)

> **100% Free & Open Source Dual-Store (Apple App Store + Google Play) Competitor Pricing, Real IAP Tiers & 1–3★ Pain-Point Clustering Engine**
> Available as a **Zero-Dependency Local MCP Server / CLI**, a **Remote Cloudflare Worker MCP Server (Streamable HTTP)**, and an **Apify Store Actor**.

- **Live Web Playground**: [https://a3152557994-ship-it.github.io/store-radar-mcp/](https://a3152557994-ship-it.github.io/store-radar-mcp/)
- **OPC Free Hub (18 Tools)**: [https://a3152557994-ship-it.github.io/opc-tools/](https://a3152557994-ship-it.github.io/opc-tools/)
- **Zero Heavy Dependencies & Zero License Gates**: Pure Node.js `>=20` / Web Standard ESM (`fetch`, `WebCrypto`). All 3 MCP tools (`probe_keyword`, `compare_matrix`, `generate_battlecard`) are **100% free out-of-the-box without requiring any license key**.
- **Dual-Store Coverage**:
  - **Apple App Store (iOS)**: Live iTunes Search API + Customer Reviews RSS (1–3★) + Live In-App Purchase (`serialized-server-data`) tier extraction (weekly/monthly/yearly/lifetime detection).
  - **Google Play (Android)**: Live Play Store Search + App Details (`application/ld+json`, installs, IAP price range, ads flag) + Star-filtered 1–3★ Reviews RPC (`oCPfdb`).

---

## Quick Integration (Zero Key Required)

### 1. Local MCP Server (Cursor / Antigravity / MCP Clients)
```json
{
  "mcpServers": {
    "store-radar": {
      "command": "npx",
      "args": ["-y", "github:a3152557994-ship-it/store-radar-mcp"]
    }
  }
}
```

### 2. Direct CLI
```bash
# Dual-store live probe (iOS + Google Play)
node ./bin/store-radar-mcp.mjs probe --country us --platform both --keywords "teleprompter"

# Cross-platform Markdown Commercial Battlecard (100% Free)
node ./bin/store-radar-mcp.mjs battlecard --country us --platform both --keywords "habit tracker,daily routine"
```

---

## MCP Tools (with 2026 Read-Only Safety Annotations)

| Tool | Tier | Description |
| :--- | :---: | :--- |
| `probe_keyword` / `probe_dual_store` | **Free** | Real-time iOS + Google Play search, real IAP pricing tiers, installs, vulnerability scores, and filtered 1–3★ complaints. |
| `compare_matrix` / `compare_dual_store_matrix` | **Free** | Multi-keyword cross-platform deduplication, subscription-trap detection, and bilingual 1–3★ pain clustering heatmap. |
| `generate_battlecard` / `generate_commercial_battlecard` | **Free** | Executive Markdown Commercial Battlecard: 0–100 Opportunity Score, dual-store pricing table, verbatim quotes, ASO hooks, and token-compact `agentSummary`. |

## Custom Development & Cooperation (数创引擎工作室)

Need custom iOS/macOS App Store development, WeChat/Alipay/Douyin mini-programs, or automated competitor intelligence pipelines?
- **Official Email**: `3152557994@qq.com` (Overseas: `a3152557994@gmail.com`)
- **WeChat / QQ**: `3152557994`

## Development & Tests

```bash
npm run sync:apify
npm test
```

## License

MIT
