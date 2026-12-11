import { useEffect, useState, type ReactNode } from "react";
import type { LeaderboardEntry, LeaderboardReport, ThinnestReport } from "../lib/api.ts";
import { pct, usdShort, utc } from "../lib/format.ts";
import { depthToCap, rankByExit, rankEntries } from "../lib/method/leaderboard.ts";
import type { DepthView } from "../lib/method/venues.ts";
import { Attribution } from "./Attribution.tsx";
import { MiniStrip } from "./DepthStrip.tsx";
import { Link } from "./router.tsx";

type Load = { state: "loading" } | { state: "done"; report: LeaderboardReport } | { state: "failed" };

/** The latest run. `slim` is for the home page's chart: entries without their depth strips. */
export function useLeaderboard(slim = false) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/leaderboard${slim ? "?slim=1" : ""}`, { signal: ctrl.signal })
      .then((r) => r.json() as Promise<LeaderboardReport>)
      .then((report) => setLoad({ state: "done", report }))
      .catch(() => {
        if (!ctrl.signal.aborted) setLoad({ state: "failed" });
      });
    return () => ctrl.abort();
  }, [slim]);
  return load;
}

/** The token page for an entry, with its top venue in the view knocked out. */
export function entryHref(e: LeaderboardEntry, view: DepthView) {
  const q = new URLSearchParams();
  if (view === "quoted") q.set("view", "quoted");
  const top = e.views[view]?.top;
  if (top) q.set("ko", top.id);
  const s = q.toString();
  return `/token/${encodeURIComponent(e.coinId)}${s ? `?${s}` : ""}`;
}

/** Each watchlist coin's thinnest hour this week, read after the table: it is computed from every snapshot. */
function useThinnest() {
  const [coins, setCoins] = useState<(ThinnestReport & { ok: true })["coins"]>({});
  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/thinnest", { signal: ctrl.signal })
      .then((r) => r.json() as Promise<ThinnestReport>)
      .then((r) => r.ok && setCoins(r.coins))
      .catch(() => {});
    return () => ctrl.abort();
  }, []);
  return coins;
}

type Sort = "exit" | "dependence";
const THIN_USD = 10_000;
/** A row is marked "estimated" when more than this share of its counted depth is pool estimates. */
const MOSTLY = 0.5;

/** R9: the largest Solana tokens, hardest to exit first (sell depth ÷ market cap), or most venue-dependent first. */
export function LeaderboardPage({ search }: { search: URLSearchParams }) {
  const load = useLeaderboard();
  const thinnest = useThinnest();
  const view: DepthView = search.get("view") === "quoted" ? "quoted" : "counted";
  const state = (children: ReactNode) => (
    <div className="sheet solo">
      <h1 className="cartouche">Leaderboard</h1>
      <p className="state">{children}</p>
    </div>
  );
  if (load.state === "loading") return state("Reading the leaderboard…");
  if (load.state === "failed") return state("Could not reach the server.");
  const res = load.report;
  if (!res.ok) {
    return state(res.status === 404 ? "The first leaderboard is computed at 03:50 UTC." : `The server returned an error (${res.status}).`);
  }

  const sort: Sort = search.get("sort") === "dependence" ? "dependence" : "exit";
  const href = (next: { view?: DepthView; sort?: Sort }) => {
    const q = new URLSearchParams();
    if ((next.view ?? view) !== "counted") q.set("view", next.view ?? view);
    if ((next.sort ?? sort) !== "exit") q.set("sort", next.sort ?? sort);
    return `/leaderboard${q.size ? `?${q}` : ""}`;
  };
  const ranked = sort === "exit" ? rankByExit(res.entries, view) : rankEntries(res.entries, view);
  const single = ranked.filter((e) => e.views[view]?.label === "single-venue").length;
  // A coin read with quoted depth but nothing in the view has $0 there, so it counts as thin.
  const thin = ranked.filter((e) => (e.views[view] ? e.views[view].totalUsd < THIN_USD : !!e.views.quoted)).length;
  // Each token's place by market cap, shown beside the cap: the table's own order is not size.
  const bySize = new Map(
    [...res.entries].sort((a, b) => (b.marketCapUsd ?? 0) - (a.marketCapUsd ?? 0)).map((e, i) => [e.coinId, i + 1] as const),
  );
  const unread = res.skipped.filter((s) => s.reason.startsWith("CoinGecko error")).length;
  return (
    <div className="sheet solo">
      <h1 className="cartouche">Leaderboard</h1>
      <section className="headline board-head">
        <p className="figs">
          <span className="fig">
            <span className="row">
              <b>{sort === "exit" ? thin : single}</b>
              <span className="of">/ {ranked.length}</span>
            </span>
            <span className="k">
              {sort === "exit" ? (
                <>
                  of the {ranked.length} largest Solana tokens have under {usdShort(THIN_USD)} of {view} sell depth within 2% of the
                  price
                </>
              ) : (
                <>of the {ranked.length} largest Solana tokens have more than 65% of their {view} sell depth on one venue</>
              )}
            </span>
          </span>
        </p>
        <p className="note">Computed {utc(res.takenAt)}. Each row opens the token with its largest venue knocked out.</p>
        {unread > 0 && (
          <p className="note">
            <b>
              {unread} {unread === 1 ? "coin" : "coins"} could not be read on this run
            </b>
            ; the next coins down took their places (see &ldquo;Passed over&rdquo;).
          </p>
        )}
      </section>

      <details className="view-opts" open={view !== "counted" || sort !== "exit" || undefined}>
        <summary>View options</summary>
        <div className="controls">
          <span className="toggle" role="group" aria-label="Depth shown">
            <Link to={href({ view: "counted" })} aria-current={view === "counted" ? "true" : undefined}>
              Counted
            </Link>
            <Link to={href({ view: "quoted" })} aria-current={view === "quoted" ? "true" : undefined}>
              Quoted
            </Link>
          </span>
          <span className="sep" aria-hidden="true" />
          <span className="k">Rank by:</span>
          <span className="toggle" role="group" aria-label="Rank tokens by">
            <Link to={href({ sort: "exit" })} aria-current={sort === "exit" ? "true" : undefined}>
              Depth ÷ market cap
            </Link>
            <Link to={href({ sort: "dependence" })} aria-current={sort === "dependence" ? "true" : undefined}>
              Dependence on one venue
            </Link>
          </span>
        </div>
      </details>

      <p className="order-line">
        {sort === "exit" ? (
          <>
            <b>Hardest to sell for their size first:</b> ranked by sell depth ÷ market cap, least first. The largest tokens are near
            the bottom.
          </>
        ) : (
          <>
            <b>Most dependent on one venue first:</b> ranked by the dependence score, highest first.
          </>
        )}
      </p>
      <div className="table-wrap">
        <table className="venues leaders stack" aria-label="Tokens ranked">
          <thead>
            <tr>
              <th className="num">#</th>
              <th>Token</th>
              <th className="num">Market cap</th>
              <th className="num">Sell depth</th>
              <th className="num" title="Sell depth ÷ market cap">÷ Cap</th>
              <th className="num" title="Dependence on one venue, 0-100">Dep.</th>
              <th title="The venues by depth, the largest knocked out, and the depth left without it">Without the largest venue</th>
            </tr>
          </thead>
          <tbody>
            {ranked.map((e, i) => (
              <LeaderLine key={e.coinId} e={e} n={i + 1} size={bySize.get(e.coinId)} view={view} thin={view === "counted" ? thinnest[e.coinId] : undefined} />
            ))}
          </tbody>
        </table>
      </div>
      <Attribution />
      <details className="explainer">
        <summary>How to read this</summary>
        <p className="note">
          {res.rule}; the first {ranked.length} with sell depth within 2% of the price on at least one venue, from CoinGecko.
          Depth marked &quot;est.&quot; comes mostly from pool reserves, not yet measured through Jupiter; it understates
          concentrated-liquidity pools and overstates pools whose funds are mostly the token itself. For the 50 watchlist
          tokens, the 7-day low under the depth is the thinnest hour of counted depth in the last week of hourly snapshots.
          Dependence is 0-100, higher meaning more of the depth on one venue. Static what-if: in practice some liquidity would
          move to the venues left.
        </p>
      </details>

      {res.skipped.length > 0 && (
        <details>
          <summary>Passed over on the way down the market cap list: {res.skipped.length} coins</summary>
          <div className="table-wrap">
            <table className="venues stack" aria-label="Coins passed over">
              <thead>
                <tr>
                  <th>Coin</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {res.skipped.map((s) => (
                  <tr key={s.coinId}>
                    <td className="lead-cell">{s.name}</td>
                    <td className="wide-cell">{s.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}

function LeaderLine({
  e,
  n,
  size,
  view,
  thin,
}: {
  e: LeaderboardEntry;
  n: number;
  size: number | undefined;
  view: DepthView;
  thin: { usd: number; at: string; latestUsd: number } | undefined;
}) {
  const l = e.views[view];
  const share = depthToCap(e, view);
  const token = (
    <td className="lead-cell">
      <Link to={entryHref(e, view)}>
        <span className="sym">{e.symbol.toUpperCase()}</span>
      </Link>{" "}
      <span className="more">
        {e.name}
        {e.partial && " (ticker limit reached)"}
      </span>
    </td>
  );
  const cap = (
    <td className="num" data-label="Market cap">
      {e.marketCapUsd !== null ? usdShort(e.marketCapUsd) : "–"}
      {size !== undefined && <span className="more">#{size} by size</span>}
    </td>
  );
  if (!l) {
    return (
      <tr>
        <td className="num rank">{n}</td>
        {token}
        {cap}
        <td colSpan={5} className="note wide-cell">
          no {view} sell depth within 2%
        </td>
      </tr>
    );
  }
  return (
    <tr>
      <td className="num rank">{n}</td>
      {token}
      {cap}
      <td className="num dep" data-label="Depth">
        {(l.estimatedShare ?? 0) > MOSTLY && (
          <span className="chip" title="Most of this depth is estimated from pool reserves, not yet measured through Jupiter">
            est.
          </span>
        )}{" "}
        {usdShort(l.totalUsd)}
        {thin && (
          <span className="more" title={`Lowest hourly total of counted depth in the last 7 days, at ${utc(thin.at)}; the latest hour read was ${usdShort(thin.latestUsd)}`}>
            7-day low {usdShort(thin.usd)}
          </span>
        )}
      </td>
      <td className="num dep" data-label="÷ Market cap">
        {share !== null ? pct(share, share < 0.001 ? 3 : 2) : "–"}
      </td>
      <td className="num" data-label="Dependence">
        <span className={`label ${l.label}`} title={l.label}>
          {Math.round(l.score)}
          <span className="sr"> {l.label}</span>
        </span>
      </td>
      <td className="bar ko-cell" data-label="Without the largest">
        <MiniStrip venues={l.strip} ko={new Set([l.top.id])} />
        <span className="more" title={`Largest venue: ${l.top.name}`}>
          <span className="d">{usdShort(l.survivingUsd)}</span> left without it
        </span>
      </td>
    </tr>
  );
}
