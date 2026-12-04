import { Hono } from "hono";
import { COIN_ID } from "../lib/api.ts";
import { withChecks } from "../lib/method/pools.ts";
import { MAX_QUERY, SOLANA_ADDRESS } from "../lib/search.ts";
import { mintOf, refreshCoinMintsIfStale, search } from "./search.ts";
import { recentChecks } from "./checks.ts";
import { runCrossChecks } from "./crosscheck.ts";
import { historyReport } from "./history.ts";
import { buildLeaderboard, latestLeaderboard } from "./leaderboard.ts";
import { takeSnapshot } from "./snapshot.ts";
import { tokenReport } from "./token.ts";
import { walletReport } from "./wallet.ts";

const app = new Hono<{ Bindings: Env }>();
const CROSS_CHECK_CRON = "35 * * * *";
const LEADERBOARD_CRON = "50 3 * * *";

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

app.get("/api/history/:id", async (c) => {
  const id = c.req.param("id");
  if (!COIN_ID.test(id)) return c.json({ ok: false, status: 400 }, 400);
  const report = await historyReport(c.env, id);
  if (!report.ok) return c.json(report, 404);
  c.header("cache-control", "public, max-age=300");
  return c.json(report);
});

app.get("/api/leaderboard", async (c) => {
  const report = await latestLeaderboard(c.env);
  if (!report.ok) return c.json(report, report.status === 404 ? 404 : 502);
  c.header("cache-control", "public, max-age=300");
  return c.json(report);
});

export default {
  fetch: app.fetch,
  async scheduled(controller, env) {
    if (controller.cron === LEADERBOARD_CRON) {
      const r = await buildLeaderboard(env, new Date(controller.scheduledTime));
      console.log(`leaderboard ${r.takenAt.toISOString()}: ${r.ranked} ranked, ${r.skipped} skipped, ${r.calls} calls`);
      return;
    }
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
