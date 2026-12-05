// R10: the token page's figures for one failed venue and one sale, and the wallet page's ranking,
// for the MCP tools (src/worker/mcp.ts).
import type { TokenReport, WalletReport } from "../api.ts";
import { days, pct, times, usdShort } from "../format.ts";
import { daysToExit, exitRoutes, type ExitRoute } from "./exit.ts";
import { headline } from "./headline.ts";
import { knockOut, presetIds, saleRatio } from "./knockout.ts";
import { poolDexOf } from "./pools.ts";
import { venuesInView, type Venue } from "./venues.ts";
import { rankHoldings, type HoldingRow } from "./wallet.ts";

const VENUES_LISTED = 10;

type Picked = { ok: true; ids: string[] } | { ok: false; message: string };

/** The venues `asked` names in the counted view: none, a preset, an ID, a name, a DEX (all its pools), or one name containing it. */
export function pickVenues(all: Venue[], venues: Venue[], asked: string): Picked {
  const q = asked.trim();
  const l = q.toLowerCase();
  if (l === "" || l === "none") return { ok: true, ids: [] };
  if (l === "largest") return { ok: true, ids: presetIds(venues, "largest") };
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
      ? {
          score: Math.round(h.dependence.score),
          label: h.dependence.label,
          largestVenue: { id: h.top.id, name: h.top.name, type: h.top.type, share: share(h.dependence.topShare) },
          // As the page's headline gives it, whatever is knocked out below.
          depthLeftWithoutLargestUsd: round(h.survivingUsd),
        }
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
  } else {
    const l = asked.trim().toLowerCase();
    lines.push(l === "" || l === "none" ? "No venue is removed." : `"${asked}" matches no venue with counted depth, so none is removed.`);
    if (h.top) lines.push(`If ${h.top.name}, the largest, went, ${usdShort(h.survivingUsd)} would be left.`);
  }
  if (sellUsd) {
    const after = gone.length > 0 ? " left" : "";
    const r = saleRatio(sellUsd, pools.depthUsd);
    const w = saleRatio(sellUsd, left.depthUsd);
    const of = (x: number | null, what: string) => (x === null ? `more than ${what} ($0)` : x <= 1 ? `${pct(x, x < 0.1 ? 1 : 0)} of ${what}` : `${times(x)} ${what}`);
    const at = (d: number | null) => (d === null ? " (no trading in 24 h)" : ` (${days(d)} at 10% of their trading)`);
    lines.push(
      `A ${usdShort(sellUsd)} sale is ${of(r, `the depth of the Solana pools${after}`)}${at(daysToExit(sellUsd, pools.volumeUsd))}` +
        `, and ${of(w, `the depth of every venue${after}, exchanges included`)}${at(daysToExit(sellUsd, left.volumeUsd))}.`,
    );
  }
  lines.push(...notes, `Page: ${url}`, "Data by Coingecko API.");
  return { ok: true as const, summary: lines.join(" "), result: structured };
}

/** A ratio for JSON: two decimals; Infinity (no depth there at all) and null become null. */
const ratio = (x: number | null) => (x === null || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);
/** "45% of", "187×", "over 1,000×": a position against a depth, ready to precede "its pool depth". */
const against = (x: number) => (x >= 1000 ? "over 1,000×" : x <= 1 ? `${pct(x, 0)} of` : times(x));

/**
 * The wallet page's figures, without its Jupiter quotes: each holding against its token's Solana
 * pools on counted depth, ranked as the page ranks them (least room to exit first).
 */
export function stressWallet(report: WalletReport & { ok: true }, origin: string) {
  const rows = rankHoldings(report.holdings, "counted", "exit");
  const listed = rows.filter((r) => !r.holding.unlisted);
  const assessed = listed.filter((r) => r.exitRatio !== null);
  const over = assessed.filter((r) => r.nowRatio !== null && r.nowRatio > 1);
  const more = assessed.filter((r) => r.flagged && !over.includes(r));
  // Counted pool depth measured through Jupiter (a converged check in the last 48 h); the rest is the reserve estimate.
  const measuredUsd = (r: HoldingRow) =>
    r.holding.map ? venuesInView(r.holding.map, "counted").reduce((n, v) => n + (v.type === "solana_pool" && v.depthSource === "measured" ? v.sellDepthUsd : 0), 0) : 0;
  // Counted by holding, not by dollar of depth, so a stablecoin's deep pools do not decide it.
  const withPools = rows.filter((r) => r.exitRatio !== null && r.poolsUsd > 0);
  const mostlyMeasured = withPools.filter((r) => measuredUsd(r) / r.poolsUsd > 0.5).length;
  const group = (rs: HoldingRow[]) => {
    const a = rs.filter((r) => r.exitRatio !== null);
    return {
      holdings: rs.length,
      assessed: a.length,
      venuesNotRead: rs.filter((r) => !r.read).length,
      largerThanPoolDepth: a.filter((r) => r.nowRatio !== null && r.nowRatio > 1).length,
      largerThanDepthWithoutLargestPool: a.filter((r) => r.flagged).length,
    };
  };
  const page = `${origin}/wallet/${report.address}`;
  const tokenPage = (r: HoldingRow) => {
    const v = r.holding.valueUsd;
    const q = v !== null && v >= 1 ? `?sell=${Math.round(v)}&held=${Math.round(v)}` : "";
    return `${origin}/token/${encodeURIComponent(r.holding.coinId)}${q}`;
  };
  // The page lists holdings with a coin page first and those without in a table of their own.
  const holdings = [...listed, ...rows.filter((r) => r.holding.unlisted)].map((r) => ({
    coinId: r.holding.coinId,
    symbol: r.holding.symbol.toUpperCase(),
    name: r.holding.name,
    mint: r.holding.mint,
    noCoinPage: r.holding.unlisted ?? false,
    valueUsd: r.holding.valueUsd === null ? null : round(r.holding.valueUsd),
    // False when CoinGecko failed on its venues: the depth and fit fields are then null, not zero.
    read: r.read,
    poolDepthUsd: r.read ? round(r.poolsUsd) : null,
    poolDepthWithoutLargestUsd: r.read ? round(r.poolsUsd - (r.top?.sellDepthUsd ?? 0)) : null,
    poolDepthMeasuredShare: r.poolsUsd > 0 ? share(measuredUsd(r) / r.poolsUsd) : null,
    largestPool: r.top && r.dependence ? { name: r.top.name, share: share(r.dependence.topShare) } : null,
    positionToPoolDepth: ratio(r.nowRatio),
    positionToPoolDepthWithoutLargest: ratio(r.exitRatio),
    daysToSell: r.exitDays,
    exchangeDepthUsd: r.read ? round(r.exchangesUsd) : null,
    largerThanPoolDepth: r.nowRatio === null ? null : r.nowRatio > 1,
    largerThanDepthWithoutLargestPool: r.exitRatio === null ? null : r.flagged,
    partial: r.holding.partial,
    page: tokenPage(r),
  }));
  const n = withPools.length;
  const estimate = "estimated from pool reserves, which can be several times off either way";
  const measured =
    n === 0
      ? ""
      : mostlyMeasured === n
        ? ` The pool depth of ${n === 1 ? "the one holding with pools is" : `all ${n} holdings with pools is`} mostly measured through Jupiter.`
        : mostlyMeasured === 0
          ? ` The pool depth of ${n === 1 ? "the one holding with pools" : `all ${n} holdings with pools`} is mostly ${estimate}.`
          : ` The pool depth of ${mostlyMeasured} of ${n} holdings with pools is mostly measured through Jupiter; for the rest it is mostly ${estimate}.`;
  const notes = [
    `No Jupiter quotes for the sales. Pool depth is CoinGecko's and misses pools it does not list.${measured} The wallet page quotes each holding's sale on Jupiter, which can show a holding larger than its pool depth selling within 2% anyway.`,
  ];
  const capped = rows.filter((r) => r.read && r.holding.partial).map((r) => r.holding.symbol.toUpperCase());
  if (capped.length > 0) notes.push(`The ticker page cap was reached for ${capped.join(", ")}: ${capped.length === 1 ? "its" : "their"} totals may be incomplete.`);
  const failed = rows.filter((r) => !r.read).length;
  if (failed > 0) notes.push(`CoinGecko returned an error for the venues of ${failed} holding${failed === 1 ? "" : "s"}; ${failed === 1 ? "it is" : "they are"} listed without figures.`);
  if (report.unranked.length > 0)
    notes.push(`${report.unranked.length} more holding${report.unranked.length === 1 ? " is" : "s are"} not assessed; notAssessed lists each with its reason.`);
  if (report.unread > 0) notes.push(`${report.unread} smaller holding${report.unread === 1 ? " was" : "s were"} not read.`);
  const structured = {
    wallet: { address: report.address, page },
    counts: {
      coinPage: group(listed),
      noCoinPage: group(rows.filter((r) => r.holding.unlisted)),
      notAssessed: report.unranked.length,
      smallerNotRead: report.unread,
      withPoolDepth: n,
      poolDepthMostlyMeasured: mostlyMeasured,
    },
    holdings,
    notAssessed: report.unranked.map((u) => ({
      symbol: u.symbol.toUpperCase(),
      name: u.name,
      mint: u.mint,
      valueUsd: u.valueUsd === null ? null : round(u.valueUsd),
      reason:
        u.reason === "limit"
          ? "past the 20 largest holdings with a coin page, which are the ones ranked"
          : "no CoinGecko coin page, and not assessed from its pools: none against SOL, USDC or USDT, the lookup failed, or past the 20 read",
    })),
    notes,
    attribution: "Data by Coingecko API",
  };

  const lines: string[] = [];
  if (rows.length === 0) lines.push("No holding worth $1 or more in this wallet could be assessed.");
  else {
    lines.push(
      assessed.length === 0
        ? `None of the ${listed.length} holdings with a CoinGecko coin has counted sell depth to assess.`
        : `${over.length} of ${assessed.length} assessed holdings ${over.length === 1 ? "is" : "are"} larger than the counted depth of ${over.length === 1 ? "its" : "their"} token's Solana pools within 2% of the price.` +
            (more.length > 0 ? ` ${more.length} more would be if ${more.length === 1 ? "its" : "their"} largest pool went.` : ""),
    );
    const unlisted = rows.filter((r) => r.holding.unlisted && r.exitRatio !== null);
    if (unlisted.length > 0) {
      const big = unlisted.filter((r) => r.nowRatio !== null && r.nowRatio > 1).length;
      lines.push(
        `${unlisted.length} more holding${unlisted.length === 1 ? " has" : "s have"} no CoinGecko coin page and ${unlisted.length === 1 ? "is" : "are"} assessed from ${unlisted.length === 1 ? "its" : "their"} pools against SOL, USDC or USDT; ${big} of them ${big === 1 ? "is" : "are"} larger than that depth.`,
      );
    }
    const worst = assessed.slice(0, 5);
    if (worst.length > 0)
      lines.push(
        "Least room first: " +
          worst
            .map((r) => {
              const v = r.holding.valueUsd === null ? "" : ` ${usdShort(r.holding.valueUsd)}`;
              const name = `${r.holding.symbol.toUpperCase()}${v}`;
              if (r.nowRatio === Infinity) return `${name}: no Solana pool depth (${usdShort(r.exchangesUsd)} on exchanges)`;
              const now = `${against(r.nowRatio!)} its pool depth (${usdShort(r.poolsUsd)})`;
              const ko = r.exitRatio === Infinity ? "nothing left without its only pool" : `${against(r.exitRatio!)} the depth left without its largest pool`;
              const d = r.exitDays === null ? "" : `, ${days(r.exitDays)} at 10% of the pools' trading`;
              return `${name}: ${now}, ${ko}${d}`;
            })
            .join("; ") +
          ".",
      );
  }
  lines.push(...notes, `Page: ${page}`, "Data by Coingecko API.");
  return { summary: lines.join(" "), result: structured };
}
