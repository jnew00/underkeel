import { and, desc, eq, gt } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import { poolChecks } from "../db/schema.ts";
import { COIN_ID, type PoolCheckView } from "../lib/api.ts";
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
  c.header("cache-control", "public, max-age=60");
  return c.json({ ...report, checks: await latestChecks(c.env, id) });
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

async function latestChecks(env: Env, coinId: string): Promise<PoolCheckView[]> {
  const rows = await drizzle(env.DB)
    .select()
    .from(poolChecks)
    .where(and(eq(poolChecks.coinId, coinId), gt(poolChecks.checkedAt, new Date(Date.now() - 48 * 3_600_000))))
    .orderBy(desc(poolChecks.checkedAt));
  const seen = new Set<string>();
  return rows.flatMap((r) => {
    if (seen.has(r.poolAddress)) return [];
    seen.add(r.poolAddress);
    const { poolAddress: pool, checkedAt, reportedUsd, jupiterUsd, status } = r;
    return [{ pool, checkedAt: checkedAt.toISOString(), reportedUsd, jupiterUsd, status }];
  });
}

export default {
  fetch: app.fetch,
  async scheduled(controller, env) {
    if (controller.cron === CROSS_CHECK_CRON) {
      const c = await runCrossChecks(env, new Date(controller.scheduledTime));
      const ok = c.rows.filter((r) => r.status === "ok").length;
      console.log(`cross-check ${c.tokens.join(",")}: ${ok} of ${c.rows.length} pools measured`);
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
