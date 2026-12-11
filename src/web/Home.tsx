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
  const load = useLeaderboard(true);
  const report = load.state === "done" && load.report.ok ? load.report : null;
  const worst = report ? (rankByExit(report.entries, "counted").find((e) => depthOf(e) !== null && e.marketCapUsd) ?? null) : null;
  return (
    <div className="home">
      <header className="night">
        <div className="night-in hero-grid">
          <div className="hero-copy">
            <p className="cartouche">
              Underkeel <small>exit liquidity for what you hold</small>
            </p>
            <h1>How much of what you hold can you actually sell?</h1>
            <p className="intro">
              A token&apos;s market cap and its quoted liquidity both overstate what a holder can sell. We count the depth that is there within 2% of
              the price, and how long a position takes to sell.
            </p>
            <section className="hero-wallet" aria-labelledby="wallet-h">
              <h2 id="wallet-h">Check a wallet</h2>
              <WalletInput initial="" />
              <p className="note">
                Or open <Link to={`/wallet/${EXAMPLE_WALLET}`}>a wallet holding about 70 Solana tokens</Link>.
              </p>
            </section>
          </div>
          <figure className="hero-chart">
            {report ? (
              <>
                <Tally entries={report.entries} />
                <DepthScatter entries={report.entries} worst={worst} tall />
                <Attribution />
              </>
            ) : (
              <p className="note">{load.state === "loading" ? "Reading the latest run…" : "No leaderboard run to show yet."}</p>
            )}
          </figure>
        </div>
      </header>
      <div className="sheet solo home-sheet">
        <section className="home-token" aria-labelledby="token-h">
          <h2 id="token-h">Or look up one token</h2>
          <SearchBox initial="" big />
        </section>
        <Market load={load} worst={worst} />
        <Explainer />
      </div>
    </div>
  );
}

const THIN_USD = 10_000;
const depthOf = (e: LeaderboardEntry) => e.views.counted?.totalUsd ?? null;
/** Read, with quoted depth, but none of it counted: $0, not missing. */
const noneCounted = (e: LeaderboardEntry) => !e.views.counted && !!e.views.quoted;

/**
 * The run's tokens as a profile: one line each, rising to its counted depth on the chart's log
 * scale, deepest first, over the chart's own plot width. Those short of $10K are shallows.
 */
function Tally({ entries }: { entries: LeaderboardEntry[] }) {
  const n = entries.length;
  const depths = entries.map((e) => depthOf(e) ?? 0).sort((a, b) => b - a);
  const low = entries.filter((e) => noneCounted(e) || (depthOf(e) ?? Infinity) < THIN_USD).length;
  const y0 = 1;
  const y1 = Math.max(5, Math.ceil(Math.log10(Math.max(...depths, 10))));
  const reach = (d: number) => (d > 10 ** y0 ? (Math.log10(d) - y0) / (y1 - y0) : 0);
  return (
    <figcaption className="hero-tally" aria-label={`${low} of the ${n} largest Solana tokens have under ${usdShort(THIN_USD)} of sell depth within 2% of the price.`}>
      <p className="tally-title" aria-hidden="true">
        The {n} largest Solana tokens
      </p>
      <p className="tally-n" aria-hidden="true">
        <b>{low}</b>
        <span>
          / {n} under <span className="d">{usdShort(THIN_USD)}</span>
        </span>
      </p>
      <div className="profile" aria-hidden="true" style={{ "--shore": reach(THIN_USD) } as CSSProperties}>
        {depths.map((d, i) => (
          <i key={i} className={d < THIN_USD ? "low" : undefined} style={{ "--h": Math.max(reach(d), 0.03), "--i": i } as CSSProperties} />
        ))}
        <span className="profile-shore">
          <span>{usdShort(THIN_USD)}</span>
        </span>
      </div>
    </figcaption>
  );
}

/** The latest leaderboard run (R9): how many have under $10K, then all of them on market cap against counted depth. */
function Market({ load, worst }: { load: ReturnType<typeof useLeaderboard>; worst: LeaderboardEntry | null }) {
  const report = load.state === "done" && load.report.ok ? load.report : null;
  if (!report) {
    return (
      <section className="market" aria-labelledby="market-h">
        <h2 id="market-h">The largest Solana tokens</h2>
        <p className="note">{load.state === "loading" ? "Reading the latest run…" : "No leaderboard run to show yet."}</p>
      </section>
    );
  }
  const n = report.entries.length;
  const zero = report.entries.filter(noneCounted).length;
  const shares = report.entries.flatMap((e) => (depthOf(e) !== null && e.marketCapUsd ? [depthOf(e)! / e.marketCapUsd] : [])).sort((a, b) => a - b);
  const median = shares.length ? (shares[Math.floor((shares.length - 1) / 2)] + shares[Math.ceil((shares.length - 1) / 2)]) / 2 : null;
  return (
    <section className="market" aria-labelledby="market-h">
      <div className="market-head">
        <h2 id="market-h">The {n} largest Solana tokens</h2>
        {worst && (
          <p className="market-lead">
            <Link to={`/token/${encodeURIComponent(worst.coinId)}`}>{worst.name}</Link> has a {usdShort(worst.marketCapUsd!)} market cap and{" "}
            <span className="d big">{usdShort(depthOf(worst)!)}</span> of sell depth within 2% of the price.
          </p>
        )}
      </div>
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
function DepthScatter({ entries, worst, tall = false }: { entries: LeaderboardEntry[]; worst: LeaderboardEntry | null; tall?: boolean }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<LeaderboardEntry | null>(null);
  const pts = entries.flatMap((e) => {
    const d = depthOf(e);
    return d !== null && d > 0 && e.marketCapUsd ? [{ e, cap: e.marketCapUsd, d }] : [];
  });
  if (pts.length < 2) return null;
  const W = width;
  const H = Math.round(tall ? Math.min(480, Math.max(300, W * 0.8)) : Math.min(460, Math.max(260, W * 0.42)));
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
          {worst && depthOf(worst) && worst.marketCapUsd && (
            <circle className="ping" cx={sx(worst.marketCapUsd)} cy={sy(depthOf(worst)!)} r={6} />
          )}
          {pts.map((p, i) => (
            <circle
              key={p.e.coinId}
              className={`dot${p.e === worst ? " worst" : ""}${p.e === hover ? " on" : ""}${p.d < THIN_USD ? " low" : ""}`}
              cx={sx(p.cap)}
              cy={sy(p.d)}
              r={p.e === worst || p.e === hover ? 6 : 4}
              style={{ "--x": (sx(p.cap) - m.l) / (W - m.l - m.r), "--fall": sy(p.d) - m.t, "--i": (i * 37) % 100 } as CSSProperties}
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
