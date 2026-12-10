import { useState, type CSSProperties, type MouseEvent, type PointerEvent } from "react";
import type { LeaderboardEntry } from "../lib/api.ts";
import { pct, usdShort } from "../lib/format.ts";
import { rankByExit } from "../lib/method/leaderboard.ts";
import { Attribution } from "./Attribution.tsx";
import { useWidth } from "./DepthStrip.tsx";
import { Explainer } from "./Explainer.tsx";
import { useLeaderboard } from "./LeaderboardPage.tsx";
import { Link, navigate } from "./router.tsx";
import { SearchBox } from "./SearchBox.tsx";
import { WalletInput } from "./WalletPage.tsx";

// The exchange hot wallet recorded in fixtures/coingecko/wallet/.
const EXAMPLE_WALLET = "2UL8hbNaoErAYNePqgQYPP9yDCDRZGWbzKW4krLqkhNL";

export function Home() {
  return (
    <div className="sheet solo home">
      <div className="home-grid">
        <div className="home-intro">
          <h1 className="cartouche">
            Underkeel <small>exit liquidity for what you hold</small>
          </h1>
          <p className="lead">How much of what you hold can you actually sell?</p>
          <p className="intro">
            A token&apos;s market cap and its quoted liquidity both overstate what a holder can sell. We count the depth that is there within 2% of
            the price, and how long a position takes to sell.
          </p>
          <h2 id="wallet-h">Check a wallet</h2>
          <WalletInput initial="" />
          <p className="note">
            Or open <Link to={`/wallet/${EXAMPLE_WALLET}`}>a wallet holding about 70 Solana tokens</Link>.
          </p>
          <h2>Or look up one token</h2>
          <SearchBox initial="" big />
          <Explainer />
        </div>
        <Market />
      </div>
    </div>
  );
}

const THIN_USD = 10_000;
const depthOf = (e: LeaderboardEntry) => e.views.counted?.totalUsd ?? null;
/** Read, with quoted depth, but none of it counted: $0, not missing. */
const noneCounted = (e: LeaderboardEntry) => !e.views.counted && !!e.views.quoted;

/**
 * The latest leaderboard run (R9): the token with the least counted depth for its market cap, then
 * all of them on market cap against counted depth.
 */
function Market() {
  const load = useLeaderboard(true);
  const report = load.state === "done" && load.report.ok ? load.report : null;
  if (!report) {
    return (
      <section className="examples market" aria-labelledby="market-h">
        <h2 id="market-h">The largest Solana tokens</h2>
        <p className="note">{load.state === "loading" ? "Reading the latest run…" : "No leaderboard run to show yet."}</p>
      </section>
    );
  }
  const n = report.entries.length;
  const worst = rankByExit(report.entries, "counted").find((e) => depthOf(e) !== null && e.marketCapUsd);
  const under = report.entries.filter((e) => noneCounted(e) || (depthOf(e) ?? Infinity) < THIN_USD).length;
  const zero = report.entries.filter(noneCounted).length;
  const shares = report.entries.flatMap((e) => (depthOf(e) !== null && e.marketCapUsd ? [depthOf(e)! / e.marketCapUsd] : [])).sort((a, b) => a - b);
  const median = shares.length ? (shares[Math.floor((shares.length - 1) / 2)] + shares[Math.ceil((shares.length - 1) / 2)]) / 2 : null;
  return (
    <section className="examples market" aria-labelledby="market-h">
      <h2 id="market-h">The {n} largest Solana tokens</h2>
      {worst && (
        <p className="market-lead">
          <Link to={`/token/${encodeURIComponent(worst.coinId)}`}>{worst.name}</Link> has a {usdShort(worst.marketCapUsd!)} market cap and{" "}
          <span className="d big">{usdShort(depthOf(worst)!)}</span> of sell depth within 2% of the price.
        </p>
      )}
      <p className="market-sub">
        <b>{under}</b> of the {n} have under {usdShort(THIN_USD)}.
      </p>
      <DepthScatter entries={report.entries} worst={worst ?? null} />
      <p className="note">
        Counted sell depth, from the run of {report.takenAt.slice(0, 10)}.
        {median !== null && <> The median token&apos;s counted depth is {pct(median, 2)} of its market cap.</>}
        {zero > 0 && (
          <> {zero === 1 ? "One has no counted depth at all and is not drawn." : `${zero} have no counted depth at all and are not drawn.`}</>
        )}{" "}
        Stablecoins, staked and wrapped tokens are left out.
      </p>
      <p>
        <Link to="/leaderboard">All {n}, ranked</Link>
      </p>
      <Attribution />
    </section>
  );
}

const HIT_PX = 12;

/** Market cap against counted depth, both on log scales: water above $10K of depth, land below. */
function DepthScatter({ entries, worst }: { entries: LeaderboardEntry[]; worst: LeaderboardEntry | null }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<LeaderboardEntry | null>(null);
  const pts = entries.flatMap((e) => {
    const d = depthOf(e);
    return d !== null && d > 0 && e.marketCapUsd ? [{ e, cap: e.marketCapUsd, d }] : [];
  });
  if (pts.length < 2) return null;
  const W = width;
  const H = Math.round(Math.min(340, Math.max(240, W * 0.6)));
  const m = { l: 46, r: 12, t: 10, b: 36 };
  const lg = Math.log10;
  const x0 = Math.floor(lg(Math.min(...pts.map((p) => p.cap))));
  const x1 = Math.max(x0 + 1, Math.ceil(lg(Math.max(...pts.map((p) => p.cap)))));
  const y0 = Math.min(Math.floor(lg(Math.min(...pts.map((p) => p.d)))), lg(THIN_USD) - 1);
  // The shore ($10K) always lies inside the plot.
  const y1 = Math.max(lg(THIN_USD) + 1, Math.ceil(lg(Math.max(...pts.map((p) => p.d)))));
  const sx = (v: number) => m.l + ((lg(v) - x0) / (x1 - x0)) * (W - m.l - m.r);
  const sy = (v: number) => m.t + (1 - (lg(v) - y0) / (y1 - y0)) * (H - m.t - m.b);
  const decades = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => 10 ** (a + i));
  const yTicks = decades(y0, y1).filter((_, i, all) => all.length <= 6 || i % 2 === (y1 - y0) % 2);
  const shore = sy(THIN_USD);
  // Depth as a share of market cap is a diagonal on log-log axes.
  const diagonal = (share: number) => {
    const a = Math.max(10 ** x0, 10 ** y0 / share);
    const b = Math.min(10 ** x1, 10 ** y1 / share);
    return a < b ? { x1: sx(a), y1: sy(a * share), x2: sx(b), y2: sy(b * share) } : null;
  };
  const read = hover ?? worst;
  // One hit test for the plot: the nearest dot within reach, so close dots each open their own token.
  const nearest = (ev: PointerEvent | MouseEvent) => {
    const box = ev.currentTarget.getBoundingClientRect();
    const [x, y] = [ev.clientX - box.left, ev.clientY - box.top];
    let best: LeaderboardEntry | null = null;
    let dist = HIT_PX ** 2;
    for (const p of pts) {
      const d = (sx(p.cap) - x) ** 2 + (sy(p.d) - y) ** 2;
      if (d <= dist) [best, dist] = [p.e, d];
    }
    return best;
  };
  return (
    <div className="scatter" ref={ref}>
      {W > 0 && (
        <svg
          width={W}
          height={H}
          className={hover ? "pointing" : undefined}
          onPointerMove={(ev) => setHover(nearest(ev))}
          onPointerLeave={() => setHover(null)}
          onClick={(ev) => {
            const e = nearest(ev);
            if (e) navigate(`/token/${encodeURIComponent(e.coinId)}`);
          }}
          role="img"
          aria-label={`Market cap against counted sell depth for ${pts.length} tokens, log scales; ${pts.filter((p) => p.d < THIN_USD).length} under ${usdShort(THIN_USD)}.`}
        >
          <rect className="water" x={m.l} y={m.t} width={W - m.l - m.r} height={shore - m.t} />
          <rect className="land" x={m.l} y={shore} width={W - m.l - m.r} height={H - m.b - shore} />
          <g className="grid">
            {yTicks.map((v) => (
              <g key={v}>
                <line x1={m.l} x2={W - m.r} y1={sy(v)} y2={sy(v)} />
                <text x={m.l - 6} y={sy(v)} dy="0.32em" textAnchor="end">
                  {usdShort(v)}
                </text>
              </g>
            ))}
            {decades(x0, x1).map((v) => (
              <g key={v}>
                <line x1={sx(v)} x2={sx(v)} y1={m.t} y2={H - m.b} />
                <text x={sx(v)} y={H - m.b + 16} textAnchor="middle">
                  {usdShort(v)}
                </text>
              </g>
            ))}
          </g>
          {[0.01, 0.0001].map((share) => {
            const l = diagonal(share);
            return (
              l && (
                <g key={share} className="ratio">
                  <line {...l} />
                  {W >= 420 && (
                    <text x={l.x2 - 4} y={l.y2 + 12} textAnchor="end">
                      {pct(share, share < 0.01 ? 2 : 0)} of market cap
                    </text>
                  )}
                </g>
              )
            );
          })}
          <line className="shore" x1={m.l} x2={W - m.r} y1={shore} y2={shore} />
          <text className="shore-label" x={W - m.r - 4} y={shore + 14} textAnchor="end">
            under {usdShort(THIN_USD)}
          </text>
          <text className="axis-title" x={W - m.r} y={H - 2} textAnchor="end">
            Market cap
          </text>
          <text className="axis-title" x={m.l + 4} y={m.t + 12}>
            Counted sell depth within 2%
          </text>
          {pts.map((p) => (
            <circle
              key={p.e.coinId}
              className={`dot${p.e === worst ? " worst" : ""}${p.e === hover ? " on" : ""}`}
              cx={sx(p.cap)}
              cy={sy(p.d)}
              r={p.e === worst || p.e === hover ? 6 : 4}
              style={{ "--x": (sx(p.cap) - m.l) / (W - m.l - m.r) } as CSSProperties}
            />
          ))}
        </svg>
      )}
      <p className="scatter-read" aria-live="polite">
        {read ? (
          <>
            <b>{read.symbol.toUpperCase()}</b> {read.name}: {usdShort(read.marketCapUsd ?? 0)} market cap,{" "}
            <span className="d">{usdShort(depthOf(read) ?? 0)}</span> counted depth.{" "}
          </>
        ) : null}
        <span className="src">Point at a dot to read it; click to open the token.</span>
      </p>
    </div>
  );
}
