import vinext from "vinext";
import { defineConfig } from "vite";
import base from "./wrangler.json";

export default defineConfig(async () => {
  process.env.CLOUDFLARE_CF_FETCH_ENABLED ??= "false";
  process.env.WRANGLER_SEND_METRICS ??= "false";
  const { cloudflare } = await import("@cloudflare/vite-plugin");
  const databaseId = process.env.SNAPLIT_D1_ID || base.d1_databases[0].database_id;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(databaseId)) {
    throw new Error("SNAPLIT_D1_ID must be a valid Cloudflare database UUID.");
  }
  return {
    plugins: [
      vinext(),
      cloudflare({
        viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
        inspectorPort: false,
        config: (config) => { config.d1_databases = [{ ...base.d1_databases[0], database_id: databaseId }]; },
      }),
    ],
  };
});
