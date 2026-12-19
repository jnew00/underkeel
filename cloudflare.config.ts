import { bindings, defineConfig, triggers } from "cf/config";

export default defineConfig({
  worker: {
    name: "last-venue-standing",
    compatibilityDate: "2026-11-29",
    entrypoint: "./src/worker/index.ts",
    observability: { enabled: true },
    domains: ["underkeel.inceptyon.io"],
    // With a domain set, workersDev defaults to false: the workers.dev host stays on for links already given out.
    workersDev: true,
    assets: {
      notFoundHandling: "single-page-application",
      // /token/* runs the Worker to add link-preview tags for the share card (R11).
      runWorkerFirst: ["/api/*", "/token/*", "/mcp"],
    },
    // Hourly snapshot job (R8) at :05; Jupiter pool cross-check (R7) at :35; leaderboard (R9) daily at 03:50 UTC.
    triggers: [
      triggers.scheduled({ schedule: "5 * * * *" }),
      triggers.scheduled({ schedule: "35 * * * *" }),
      triggers.scheduled({ schedule: "50 3 * * *" }),
    ],
    env: {
      ASSETS: bindings.assets(),
      // Migrations live in drizzle/ and are applied with `cf d1 migrations apply` (npm run db:migrate:*).
      DB: bindings.d1({ name: "last-venue-standing", id: "7bcbed11-5fca-446c-bfb7-a8c1b979ea9c" }),
      // Limits on the routes that spend CoinGecko calls, whose key's quota is shared (src/worker/limits.ts):
      // per client, and for all clients together at one Cloudflare location.
      LOOKUP_LIMIT: bindings.rateLimit({ namespace: "7301", simple: { limit: 30, period: 60 } }),
      WALLET_LIMIT: bindings.rateLimit({ namespace: "7302", simple: { limit: 3, period: 60 } }),
      GLOBAL_LOOKUP_LIMIT: bindings.rateLimit({ namespace: "7303", simple: { limit: 120, period: 60 } }),
      GLOBAL_WALLET_LIMIT: bindings.rateLimit({ namespace: "7304", simple: { limit: 6, period: 60 } }),
      // GET /api/tx/:signature (R15): a pending sale's status checks, apart from the CoinGecko lookups.
      TX_LIMIT: bindings.rateLimit({ namespace: "7305", simple: { limit: 20, period: 60 } }),
      GLOBAL_TX_LIMIT: bindings.rateLimit({ namespace: "7306", simple: { limit: 300, period: 60 } }),
      // Local dev reads it from the process environment (opr); production uses `wrangler secret put`.
      CG_API_KEY: bindings.secret(),
    },
  },
});
