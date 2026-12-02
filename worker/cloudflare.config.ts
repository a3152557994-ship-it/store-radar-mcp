import { bindings, defineConfig } from "@cloudflare/config";

export default defineConfig({
  worker: {
    name: "store-radar-mcp",
    compatibilityDate: "2026-10-01",
    entrypoint: "./index.mjs",
    workersDev: true,
    env: {
      CREEM_API_BASE_URL: bindings.text("https://api.creem.io/v1"),
      CREEM_CHECKOUT_URL: bindings.text("https://a3152557994-ship-it.github.io/store-radar-mcp/#pricing"),
      LICENSE_KV: bindings.kv({
        id: "a2e21e4124824ea393af32835347ff2a",
      }),
    },
  },
});
