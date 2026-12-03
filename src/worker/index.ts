import { Hono } from "hono";
import { COIN_ID } from "../lib/api.ts";
import { MAX_QUERY, SOLANA_ADDRESS } from "../lib/search.ts";
import { refreshCoinMintsIfStale, search } from "./search.ts";
import { takeSnapshot } from "./snapshot.ts";
import { tokenReport } from "./token.ts";
import { walletReport } from "./wallet.ts";

const app = new Hono<{ Bindings: Env }>();

app.get("/api/token/:id", async (c) => {
  const id = c.req.param("id");
  if (!COIN_ID.test(id)) return c.json({ ok: false, status: 400 }, 400);
  const report = await tokenReport(c.env.CG_API_KEY, id);
  if (!report.ok) return c.json(report, report.status === 404 ? 404 : 502);
  c.header("cache-control", "public, max-age=60");
  return c.json(report);
});

app.get("/api/search", async (c) => {
  const q = (c.req.query("q") ?? "").trim();
  if (!q || q.length > MAX_QUERY) return c.json({ ok: false, status: 400 }, 400);
  const result = await search(c.env, q);
  if (!result.ok) return c.json(result, 502);
  c.header("cache-control", "public, max-age=60");
  return c.json(result);
});

app.get("/api/wallet/:address", async (c) => {
  const address = c.req.param("address");
  if (!SOLANA_ADDRESS.test(address)) return c.json({ ok: false, status: 400 }, 400);
  const report = await walletReport(c.env.CG_API_KEY, address);
  if (!report.ok) return c.json(report, report.status === 400 || report.status === 404 ? report.status : 502);
  c.header("cache-control", "public, max-age=60");
  return c.json(report);
});

export default {
  fetch: app.fetch,
  async scheduled(controller, env) {
    const r = await takeSnapshot(env, new Date(controller.scheduledTime));
    console.log(
      `snapshot ${r.takenAt.toISOString()}: ${r.tokensOk} tokens ok, ${r.failed.length} failed, ${r.calls} calls, ${r.rows} rows`,
    );
    try {
      const n = await refreshCoinMintsIfStale(env);
      if (n !== null) console.log(`coin_mints refreshed: ${n} Solana coins`);
    } catch (e) {
      console.log(`coin_mints refresh failed: ${e instanceof Error ? e.message : e}`);
    }
  },
} satisfies ExportedHandler<Env>;
