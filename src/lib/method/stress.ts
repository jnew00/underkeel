// R10: the token page's figures for one failed venue and one sale, for the MCP tool (src/worker/mcp.ts).
import type { TokenReport } from "../api.ts";
import { days, pct, times, usdShort } from "../format.ts";
import { daysToExit, exitRoutes, type ExitRoute } from "./exit.ts";
import { headline } from "./headline.ts";
import { knockOut, presetIds, saleRatio } from "./knockout.ts";
import { poolDexOf } from "./pools.ts";
import { venuesInView, type Venue } from "./venues.ts";

const VENUES_LISTED = 10;

type Picked = { ok: true; ids: string[] } | { ok: false; message: string };

/** The venues `asked` names in the counted view: a preset, an ID, a name, a DEX (all its pools), or one name containing it. */
export function pickVenues(all: Venue[], venues: Venue[], asked: string): Picked {
  const q = asked.trim();
  const l = q.toLowerCase();
  if (l === "" || l === "largest") return { ok: true, ids: presetIds(venues, "largest") };
  if (l === "all_exchanges" || l === "exchanges") return { ok: true, ids: presetIds(venues, "exchanges") };
  if (l === "all_pools" || l === "solana_pools" || l === "pools") return { ok: true, ids: presetIds(venues, "solana_pools") };
  const tries = [
    venues.filter((v) => v.id === q),
    venues.filter((v) => v.id.toLowerCase() === l || v.name.toLowerCase() === l),
    // A DEX: its matched pools by onchain DEX ID, its unmatched ones by the ticker's market (raydium2 is raydium).
    venues.filter((v) => v.type === "solana_pool" && (v.pool?.dexId ?? poolDexOf(v.id.split(":")[0])).toLowerCase() === poolDexOf(l)),
  ];
  const hit = tries.find((t) => t.length > 0);
  if (hit) return { ok: true, ids: hit.map((v) => v.id) };
  const near = venues.filter((v) => v.name.toLowerCase().includes(l));
  if (near.length === 1) return { ok: true, ids: [near[0].id] };
  const idle = all.find((v) => v.idle && (v.id.toLowerCase() === l || v.name.toLowerCase() === l));
  if (idle) return { ok: false, message: `${idle.name} is idle (its order book is more than a day of its own trading), so counted depth already leaves it out.` };
  const list = (near.length > 1 ? near : venues).slice(0, VENUES_LISTED).map((v) => `${v.name} (id ${v.id})`);
  const lead = near.length > 1 ? `"${q}" matches ${near.length} venues` : `No venue "${q}" with counted depth`;
  return { ok: false, message: `${lead}. Name one of: ${list.join("; ")}; or largest, all_exchanges, all_pools.` };
}

const round = (n: number) => Math.round(n);
const share = (n: number | null) => (n === null ? null : Math.round(n * 10_000) / 10_000);

/** The token page's figures for one knock-out and sale, on counted depth, as a summary line and a structured result. */
export function stress(report: TokenReport & { ok: true }, asked: string, sellUsd: number | undefined, origin: string) {
  const map = report.map;
  const venues = venuesInView(map, "counted");
  const picked = pickVenues(map.venues, venues, asked);
  if (!picked.ok) return picked;
  const h = headline(map, "counted");
  const ko = new Set(picked.ids);
  const result = knockOut(venues, ko);
  const gone = venues.filter((v) => ko.has(v.id));
  const [all, pools, without] = exitRoutes(venues, ko);
  // With nothing removed (a preset that matches no venue), every venue is left, as on the page.
  const left = gone.length > 0 ? without : all;
  const symbol = report.symbol?.toUpperCase() ?? null;
  const name = symbol ? `${map.name} (${symbol})` : map.name;
  const p = h.parts;

  const q = new URLSearchParams();
  if (picked.ids.length) q.set("ko", picked.ids.join(","));
  if (sellUsd) q.set("sell", String(sellUsd));
  const url = `${origin}/token/${encodeURIComponent(map.coinId)}${q.toString() ? `?${q}` : ""}`;

  const route = (r: ExitRoute) => ({
    venueCount: r.venueCount,
    depthUsd: round(r.depthUsd),
    saleShareOfDepth: sellUsd ? share(saleRatio(sellUsd, r.depthUsd)) : undefined,
    daysToSell: sellUsd ? daysToExit(sellUsd, r.volumeUsd) : undefined,
  });
  const notes: string[] = [];
  if (report.poolsFailed !== undefined) notes.push("CoinGecko's pool list did not load: each pool is estimated from its ticker, without its Jupiter checks.");
  if (p.countedUsd > 0 && p.estimatedUsd > 0.5 * p.countedUsd)
    notes.push("Most of the counted depth is estimated from pool reserves, not measured through Jupiter; it can be several times off either way.");
  if (report.hitPageCap) notes.push("The ticker page cap was reached: the totals may be incomplete.");
  if (map.unlisted) notes.push("No CoinGecko coin page: the venues are its Solana pools against SOL, USDC or USDT alone.");

  const structured = {
    token: { id: map.coinId, name: map.name, symbol, mint: report.mint ?? null, marketCapUsd: map.marketCapUsd, dataAsOf: map.dataAsOf },
    depth: {
      view: "counted",
      totalUsd: round(p.countedUsd),
      quotedUsd: round(h.quotedUsd),
      solanaPoolsUsd: round(p.poolsUsd),
      exchangesUsd: round(p.activeUsd),
      estimatedShare: p.countedUsd > 0 ? share(p.estimatedUsd / p.countedUsd) : null,
      shareOfMarketCap: map.marketCapUsd && map.marketCapUsd > 0 ? p.countedUsd / map.marketCapUsd : null,
      venueCount: venues.length,
    },
    dependence: h.dependence && h.top
      ? { score: Math.round(h.dependence.score), label: h.dependence.label, largestVenue: { id: h.top.id, name: h.top.name, type: h.top.type, share: share(h.dependence.topShare) } }
      : null,
    failed: {
      asked,
      venues: gone.map((v) => ({ id: v.id, name: v.name, type: v.type, depthUsd: round(v.sellDepthUsd) })),
      depthLeftUsd: round(result.survivingUsd),
      lostUsd: round(result.lostUsd),
      shareLost: share(result.fractionLost),
    },
    sale: sellUsd ? { usd: sellUsd, solanaPoolsLeft: route(pools), everyVenueLeft: route(left), participation: 0.1 } : undefined,
    venues: venues.slice(0, VENUES_LISTED).map((v) => ({
      id: v.id,
      name: v.name,
      type: v.type,
      depthUsd: round(v.sellDepthUsd),
      share: p.countedUsd > 0 ? share(v.sellDepthUsd / p.countedUsd) : null,
      // Pools: measured through Jupiter, or estimated from the reserve (venuesInView); exchanges as CoinGecko reports them.
      depthSource: v.depthSource ?? "reported",
    })),
    moreVenues: Math.max(0, venues.length - VENUES_LISTED),
    notes,
    page: url,
    attribution: "Data by Coingecko API",
  };

  const lines = [
    p.countedUsd > 0
      ? `${name}: ${usdShort(p.countedUsd)} of counted sell depth within 2% of the price on ${venues.length} venue${venues.length === 1 ? "" : "s"}, ${usdShort(p.poolsUsd)} of it in Solana pools.`
      : `${name}: no counted sell depth within 2% of the price.`,
  ];
  if (h.dependence && h.top) lines.push(`Dependence ${Math.round(h.dependence.score)}/100 (${h.dependence.label}): ${h.top.name} holds ${pct(h.dependence.topShare, 0)}.`);
  if (gone.length > 0) {
    const who = gone.length === 1 ? gone[0].name : `${gone.length} venues`;
    lines.push(`Without ${who}, ${usdShort(result.survivingUsd)} is left (${pct(result.fractionLost ?? 0, 0)} lost).`);
  } else lines.push("Nothing to knock out.");
  if (sellUsd) {
    const r = saleRatio(sellUsd, pools.depthUsd);
    const w = saleRatio(sellUsd, left.depthUsd);
    const of = (x: number | null, what: string) => (x === null ? `more than ${what} ($0)` : x <= 1 ? `${pct(x, x < 0.1 ? 1 : 0)} of ${what}` : `${times(x)} ${what}`);
    const d = daysToExit(sellUsd, pools.volumeUsd);
    lines.push(
      `A ${usdShort(sellUsd)} sale is ${of(r, "the depth of the Solana pools left")}` +
        (d === null ? " (no trading in them in 24 h)" : ` (${days(d)} at 10% of their trading)`) +
        `, and ${of(w, "the depth left counting exchanges")}.`,
    );
  }
  lines.push(...notes, `Page: ${url}`, "Data by Coingecko API.");
  return { ok: true as const, summary: lines.join(" "), result: structured };
}
