import { and, desc, gt, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import { poolChecks } from "../db/schema.ts";
import { COIN_ID, type PoolCheckView } from "../lib/api.ts";
import { withChecks } from "../lib/method/pools.ts";
import { MAX_QUERY, SOLANA_ADDRESS } from "../lib/search.ts";
import { mintOf, refreshCoinMintsIfStale, search } from "./search.ts";
import { runCrossChecks } from "./crosscheck.ts";
import { takeSnapshot } from "./snapshot.ts";
import { tokenReport } from "./token.ts";
import { walletReport } from "./wallet.ts";

const app = new Hono<{ Bindings: Env }>();
const CROSS_CHECK_CRON = "35 * * * *";

app.get("/api/token/:id", async (c) => {
  const id = c.req.param("id");
  if (!COIN_ID.test(id)) return c.json({ ok: false, status: 400 }, 400);
  let mint: string | null = null;
  try {
    mint = await mintOf(c.env, id);
  } catch {
    // No mint means no pool addresses; the venue map still works.
  }
  const report = await tokenReport(c.env.CG_API_KEY, id, mint);
  if (!report.ok) return c.json(report, report.status === 404 ? 404 : 502);
  const checks = (await recentChecks(c.env, [id])).get(id) ?? [];
  c.header("cache-control", "public, max-age=60");
  return c.json({ ...report, map: withChecks(report.map, checks), checks });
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
  const checks = await recentChecks(c.env, report.holdings.map((h) => h.coinId));
  const holdings = report.holdings.map((h) => (h.map ? { ...h, map: withChecks(h.map, checks.get(h.coinId) ?? []) } : h));
  c.header("cache-control", "public, max-age=60");
  return c.json({ ...report, holdings });
});

/** Jupiter checks from the last 48 hours by coin, newest first. A pool selling one coin is a different check from the same pool selling the other. */
async function recentChecks(env: Env, coinIds: string[]): Promise<Map<string, PoolCheckView[]>> {
  const out = new Map<string, PoolCheckView[]>();
  if (coinIds.length === 0) return out;
  const rows = await drizzle(env.DB)
    .select()
    .from(poolChecks)
    .where(and(inArray(poolChecks.coinId, coinIds), gt(poolChecks.checkedAt, new Date(Date.now() - 48 * 3_600_000))))
    .orderBy(desc(poolChecks.checkedAt));
  for (const r of rows) {
    const { poolAddress: pool, checkedAt, reportedUsd, jupiterUsd, status } = r;
    const list = out.get(r.coinId) ?? [];
    list.push({ pool, checkedAt: checkedAt.toISOString(), reportedUsd, jupiterUsd, status });
    out.set(r.coinId, list);
  }
  return out;
}

export default {
  fetch: app.fetch,
  async scheduled(controller, env) {
    if (controller.cron === CROSS_CHECK_CRON) {
      const c = await runCrossChecks(env, new Date(controller.scheduledTime));
      const ok = c.rows.filter((r) => r.status === "ok").length;
      const failed = c.failed.length ? `; CoinGecko failed for ${c.failed.join(", ")}` : "";
      console.log(`cross-check ${c.tokens.join(",")}: ${ok} of ${c.rows.length} pools measured${failed}`);
      return;
    }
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
