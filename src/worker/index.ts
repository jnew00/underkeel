import { Hono, type MiddlewareHandler } from "hono";
import { COIN_ID } from "../lib/api.ts";
import { withChecks } from "../lib/method/pools.ts";
import { MAX_QUERY, SOLANA_ADDRESS } from "../lib/search.ts";
import { coinLabel, coinOfMint, mintOf, refreshCoinMintsIfStale, search } from "./search.ts";
import { recentChecks } from "./checks.ts";
import { runCrossChecks } from "./crosscheck.ts";
import { historyReport, thinnestReport } from "./history.ts";
import { buildLeaderboard, latestLeaderboard } from "./leaderboard.ts";
import { takeSnapshot } from "./snapshot.ts";
import { tokenReport, unlistedReport } from "./token.ts";
import { walletReport } from "./wallet.ts";

const app = new Hono<{ Bindings: Env }>();
const CROSS_CHECK_CRON = "35 * * * *";
const LEADERBOARD_CRON = "50 3 * * *";

/**
 * Per-IP limits on the routes that call CoinGecko: the key's monthly quota and per-minute limit are
 * shared, and nothing else stops one client from spending them. Cached answers count too. A token
 * page, a search or a share card is one lookup (30 a minute); a wallet is several hundred calls at
 * worst (3 a minute). The D1-only routes (history, leaderboard, thinnest) are not limited.
 */
const perIp =
  (limit: (env: Env) => RateLimit): MiddlewareHandler<{ Bindings: Env }> =>
  async (c, next) => {
    const { success } = await limit(c.env).limit({ key: c.req.header("cf-connecting-ip") ?? "local" });
    if (!success) return c.json({ ok: false, status: 429 }, 429, { "retry-after": "60" });
    await next();
  };
app.use("/api/token/*", perIp((env) => env.LOOKUP_LIMIT));
app.use("/api/search", perIp((env) => env.LOOKUP_LIMIT));
app.use("/api/card/*", perIp((env) => env.LOOKUP_LIMIT));
app.use("/api/wallet/*", perIp((env) => env.WALLET_LIMIT));

app.get("/api/token/:id", async (c) => {
  let id = c.req.param("id");
  let mint: string | null = null;
  if (SOLANA_ADDRESS.test(id)) {
    // A mint: its coin when CoinGecko lists one, else its Solana pools alone.
    mint = id;
    let coinId = await coinOfMint(c.env, mint).catch(() => null);
    if (!coinId) {
      const r = await unlistedReport(c.env.CG_API_KEY, mint);
      if (r.ok) {
        c.header("cache-control", "public, max-age=60");
        return c.json(r);
      }
      if (!("coinId" in r)) return c.json(r, r.status === 404 ? 404 : 502);
      coinId = r.coinId;
    }
    id = coinId;
  } else if (!COIN_ID.test(id)) return c.json({ ok: false, status: 400 }, 400);
  else {
    try {
      mint = await mintOf(c.env, id);
    } catch {
      // No mint means no pool addresses; the venue map still works.
    }
  }
  const report = await tokenReport(c.env.CG_API_KEY, id, mint);
  if (!report.ok) return c.json(report, report.status === 404 ? 404 : 502);
  const [checks, label] = await Promise.all([recentChecks(c.env, [id]).then((m) => m.get(id) ?? []), coinLabel(c.env, id).catch(() => null)]);
  c.header("cache-control", report.poolsFailed === undefined ? "public, max-age=60" : "no-store");
  return c.json({ ...report, map: withChecks(report.map, checks), checks, ...(label ? { symbol: label.symbol } : {}) });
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

app.get("/api/thinnest", async (c) => {
  const report = await thinnestReport(c.env);
  c.header("cache-control", "public, max-age=1800");
  return c.json(report);
});

// R11: the share card for a token page's state, and the tags that make link previews show it.
app.get("/api/card/:id", async (c) => {
  const id = c.req.param("id");
  if (!COIN_ID.test(id)) return c.text("bad coin id", 400);
  const view = c.req.query("view") === "quoted" ? "quoted" : "counted";
  const ko = (c.req.query("ko") ?? "").split(",").filter(Boolean).slice(0, 50);
  // Loaded on first use, so the image renderer's wasm stays out of every other route's start-up.
  const { shareCard } = await import("./card.ts");
  const card = await shareCard(c.env, new URL(c.req.url).origin, id, view, ko);
  if (!card.ok) return c.text(`CoinGecko error ${card.status || "network"}`, card.status === 404 ? 404 : 502);
  return c.body(card.png, 200, { "content-type": "image/png", "cache-control": card.degraded ? "no-store" : "public, max-age=600" });
});

app.get("/token/:id", async (c) => {
  const url = new URL(c.req.url);
  const page = await c.env.ASSETS.fetch(new URL("/", url.origin));
  const id = c.req.param("id");
  if (!COIN_ID.test(id) || !page.ok) return page;
  let label: { name: string; symbol: string } | null = null;
  try {
    label = await coinLabel(c.env, id);
  } catch {
    // The preview falls back to the coin ID.
  }
  const card = new URL(`/api/card/${id}`, url.origin);
  for (const k of ["view", "ko"]) {
    const v = url.searchParams.get(k);
    if (v) card.searchParams.set(k, v);
  }
  const name = label ? `${label.name} (${label.symbol.toUpperCase()})` : id;
  const title = `${name}: how much can be sold`;
  const description = `How much of ${name} can be sold before the price falls 2%, venue by venue, and what is left if one goes away. Data by Coingecko API.`;
  const tags = [
    ["og:type", "website"],
    ["og:site_name", "Underkeel"],
    ["og:title", title],
    ["og:description", description],
    ["og:url", url.href],
    ["og:image", card.href],
    ["og:image:width", "1200"],
    ["og:image:height", "630"],
    ["og:image:alt", `${name}'s ±2% sell depth by venue, with knocked-out venues as land`],
  ]
    .map(([p, v]) => `<meta property="${p}" content="${attr(v)}" />`)
    .concat(`<meta name="twitter:card" content="summary_large_image" />`)
    .join("");
  return new HTMLRewriter()
    .on("title", { element: (e) => void e.setInnerContent(`${title} · Underkeel`) })
    .on("head", { element: (e) => void e.append(tags, { html: true }) })
    .transform(page);
});

const attr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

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
