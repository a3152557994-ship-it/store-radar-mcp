import { defineConfig } from "vite";
import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig({
  plugins: [
    cloudflare({
      config: {
        name: "store-radar-mcp",
        main: "./index.mjs",
        compatibility_date: "2026-10-01",
        workers_dev: true,
        vars: {
          CREEM_API_BASE_URL: "https://api.creem.io/v1",
          CREEM_CHECKOUT_URL: "https://a3152557994-ship-it.github.io/store-radar-mcp/",
        },
      },
    }),
  ],
});
