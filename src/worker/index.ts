import { Hono, type MiddlewareHandler } from "hono";
import { COIN_ID } from "../lib/api.ts";
import { MAX_QUERY } from "../lib/search.ts";
import { coinLabel, refreshCoinMintsIfStale, search } from "./search.ts";
import { runCrossChecks } from "./crosscheck.ts";
import { historyReport, storeThinnest, thinnestReport } from "./history.ts";
import { buildLeaderboard, latestLeaderboard, slimLeaderboard } from "./leaderboard.ts";
import { takeSnapshot } from "./snapshot.ts";
import { mcp } from "./mcp.ts";
import { pageReport, walletPageReport } from "./page.ts";
import { recordCalls } from "./budget.ts";
import { gate } from "./limits.ts";
import { ipKey } from "../lib/ip.ts";
import { isSignature, lookupTables, rpc, sendSigned, txStatus } from "../lib/solanaRpc.ts";
import { base58, decodeTx, fromBase58, fromBase64 } from "../lib/solanaTx.ts";

const app = new Hono<{ Bindings: Env }>();
const CROSS_CHECK_CRON = "35 * * * *";
const LEADERBOARD_CRON = "50 3 * * *";

// Sent on every Worker response; public/_headers sends the same on the static files. The browser
// calls only this origin and Jupiter (quotes); wallet icons are data: URLs; React sets inline styles.
const SECURITY_HEADERS = {
  "content-security-policy":
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; " +
    "connect-src 'self' https://api.jup.ag https://solana-rpc.publicnode.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
};
app.use(async (c, next) => {
  await next();
  // Not the policy on localhost: Vite's dev server puts an inline script in the page.
  const dev = new URL(c.req.url).hostname === "localhost";
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) if (!dev || k !== "content-security-policy") c.header(k, v);
  // The CoinGecko calls this request sent go on the hour's count (budget.ts).
  c.executionCtx.waitUntil(recordCalls(c.env));
});

/**
 * The routes that call CoinGecko are limited per client and for all clients together, and stop
 * when the Worker's call budget is spent (limits.ts): the key's monthly quota and per-minute limit
 * are shared. Cached answers count too. A token page, a search or a share card is one lookup; a
 * wallet is a hundred calls or more. The D1-only routes (history, leaderboard, thinnest) are not limited.
 */
const limited =
  (kind: "lookup" | "wallet"): MiddlewareHandler<{ Bindings: Env }> =>
  async (c, next) => {
    const g = await gate(c.env, c.req.header("cf-connecting-ip"), kind);
    if (g === "rate") return c.json({ ok: false, status: 429 }, 429, { "retry-after": "60" });
    if (g === "budget") return c.json({ ok: false, status: 503, budget: true }, 503, { "retry-after": "3600" });
    await next();
  };
app.use("/api/token/*", limited("lookup"));
app.use("/api/search", limited("lookup"));
app.use("/api/card/*", limited("lookup"));
app.use("/api/wallet/*", limited("wallet"));

app.get("/api/token/:id", async (c) => {
  const r = await pageReport(c.env, c.req.param("id"));
  if (!r.ok) return c.json(r, r.status === 400 || r.status === 404 ? r.status : 502);
  c.header("cache-control", r.cacheable ? "public, max-age=60" : "no-store");
  return c.json(r.report);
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
  const report = await walletPageReport(c.env, c.req.param("address"));
  if (!report.ok) return c.json(report, report.status === 400 || report.status === 404 ? report.status : 502);
  c.header("cache-control", "public, max-age=60");
  return c.json(report);
});

// R15: whether a sale's transaction landed, for a wallet page whose sale is pending. The Worker
// asks a free RPC (solanaRpc.ts). No CoinGecko call, so no call budget: limits of its own, per
// client and for all clients together at one location.
app.get("/api/tx/:signature", async (c) => {
  const signature = c.req.param("signature");
  const lvbh = c.req.query("lvbh");
  if (!isSignature(signature) || (lvbh !== undefined && !/^\d{1,12}$/.test(lvbh))) return c.json({ state: "unknown" }, 400);
  // Only this site's pages ask: another site could spend a visitor's allowance and delay their sale's settling.
  const site = c.req.header("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return c.json({ state: "unknown" }, 403);
  if (!(await c.env.TX_LIMIT.limit({ key: ipKey(c.req.header("cf-connecting-ip")) })).success || !(await c.env.GLOBAL_TX_LIMIT.limit({ key: "all" })).success) {
    return c.json({ state: "unknown" }, 429, { "retry-after": "30" });
  }
  try {
    const read = () => txStatus(rpc(), signature, lvbh ? Number(lvbh) : null);
    // PublicNode rate-limits Cloudflare's shared outgoing addresses now and then: once more after a pause.
    const status = await read().catch(() => new Promise((r) => setTimeout(r, 800)).then(read));
    return c.json(status, 200, { "cache-control": "no-store" });
  } catch (e) {
    console.error("tx status", String(e).slice(0, 200));
    return c.json({ state: "unknown" }, 502);
  }
});

// R15: sends a sale's signed transaction through the same RPC, for a page whose wallet changed
// the transaction (Phantom's Lighthouse checks) and Jupiter would not take it as signed. Only a
// transaction with one signature, which the RPC simulates before it forwards it.
app.post("/api/tx", async (c) => {
  const site = c.req.header("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return c.json({ state: "unknown" }, 403);
  if (Number(c.req.header("content-length") ?? 0) > 4096) return c.json({ state: "unknown" }, 413);
  const body = (await c.req.json().catch(() => null)) as { tx?: unknown } | null;
  const tx = typeof body?.tx === "string" && body.tx.length <= 4096 ? body.tx : "";
  let signature: string;
  try {
    const d = decodeTx(fromBase64(tx));
    if (d.signatures.length !== 1 || d.requiredSignatures !== 1) throw new Error("signers");
    signature = base58(d.signatures[0]);
  } catch {
    return c.json({ state: "unknown" }, 400);
  }
  if (!(await c.env.TX_LIMIT.limit({ key: ipKey(c.req.header("cf-connecting-ip")) })).success || !(await c.env.GLOBAL_TX_LIMIT.limit({ key: "all" })).success) {
    return c.json({ state: "unknown" }, 429, { "retry-after": "30" });
  }
  try {
    return c.json(await sendSigned(rpc(), tx, signature), 200, { "cache-control": "no-store" });
  } catch (e) {
    console.error("tx send", String(e).slice(0, 200));
    return c.json({ state: "unknown" }, 502);
  }
});

// R15: the addresses in a sale's lookup tables, for a page whose wallet compiled the transaction
// again (walletChange compares accounts by address). Up to 8 tables.
app.get("/api/alt", async (c) => {
  const tables = [...new Set((c.req.query("t") ?? "").split(",").filter(Boolean))];
  if (tables.length === 0 || tables.length > 8 || tables.some((t) => fromBase58(t)?.length !== 32)) return c.json({ ok: false }, 400);
  const site = c.req.header("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return c.json({ ok: false }, 403);
  if (!(await c.env.TX_LIMIT.limit({ key: ipKey(c.req.header("cf-connecting-ip")) })).success || !(await c.env.GLOBAL_TX_LIMIT.limit({ key: "all" })).success) {
    return c.json({ ok: false }, 429, { "retry-after": "30" });
  }
  try {
    return c.json({ ok: true, tables: await lookupTables(rpc(), tables) }, 200, { "cache-control": "no-store" });
  } catch (e) {
    console.error("lookup tables", String(e).slice(0, 200));
    return c.json({ ok: false }, 502);
  }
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
  const id = c.req.param("id");
  // The name is read while the page is fetched (kept per isolate, search.ts); without one the preview shows the coin ID.
  const [page, label] = await Promise.all([
    c.env.ASSETS.fetch(new URL("/", url.origin)),
    COIN_ID.test(id) ? coinLabel(c.env, id).catch(() => null) : null,
  ]);
  if (!COIN_ID.test(id) || !page.ok) return page;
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

// R10: the MCP server for agents (POST only: no server-sent stream is offered).
app.post("/mcp", mcp);
app.on(["GET", "DELETE"], "/mcp", (c) => c.text("Method Not Allowed", 405, { allow: "POST" }));

// `?slim=1` is the home page's chart: the entries without their depth strips or the skipped list.
app.get("/api/leaderboard", async (c) => {
  const report = await latestLeaderboard(c.env);
  if (!report.ok) return c.json(report, report.status === 404 ? 404 : 502);
  c.header("cache-control", "public, max-age=300");
  return c.json(c.req.query("slim") ? slimLeaderboard(report) : report);
});

export default {
  fetch: app.fetch,
  async scheduled(controller, env) {
    try {
      await job(controller, env);
    } finally {
      // The job's CoinGecko calls go on the hour's count; hours past two days are dropped.
      await recordCalls(env, true);
    }
  },
} satisfies ExportedHandler<Env>;

async function job(controller: ScheduledController, env: Env) {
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
  try {
    if (!(await storeThinnest(env))) console.log("thinnest report not stored: a coin's history could not be read");
  } catch (e) {
    console.log(`thinnest report failed: ${e instanceof Error ? e.message : e}`);
  }
}
