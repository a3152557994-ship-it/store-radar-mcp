import { defineConfig } from "cloudflare/config";

export default defineConfig({
  name: "store-radar-mcp",
  main: "./index.mjs",
  compatibilityDate: "2026-10-01",
  vars: {
    CREEM_API_BASE_URL: "https://api.creem.io/v1",
    CREEM_CHECKOUT_URL: "https://a3152557994-ship-it.github.io/store-radar-mcp/",
  },
});
