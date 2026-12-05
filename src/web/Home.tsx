import type { LeaderboardEntry } from "../lib/api.ts";
import { pct } from "../lib/format.ts";
import { Attribution } from "./Attribution.tsx";
import { Explainer } from "./Explainer.tsx";
import { useLeaderboard } from "./LeaderboardPage.tsx";
import { Link } from "./router.tsx";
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
            Soundings <small>exit liquidity for what you hold</small>
          </h1>
          <p className="lead">How much of what you hold can you actually sell?</p>
          <p className="intro">
            A token&apos;s market cap and its quoted liquidity both overstate what a holder can sell. We count the depth that
            is there within 2% of the price, and how long a position takes to sell.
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

const BANDS = [
  { below: 10_000, label: "Under $10K" },
  { below: 100_000, label: "$10K to $100K" },
  { below: 1_000_000, label: "$100K to $1M" },
  { below: Infinity, label: "$1M or more" },
];
const EXAMPLES = 3;

/** The latest leaderboard run (R9) by counted sell depth: how many of the 100 fall in each band. */
function Market() {
  const load = useLeaderboard();
  const report = load.state === "done" && load.report.ok ? load.report : null;
  if (!report) {
    return (
      <section className="examples market" aria-labelledby="market-h">
        <h2 id="market-h">The largest Solana tokens</h2>
        <p className="note">{load.state === "loading" ? "Reading the latest run…" : "No leaderboard run to show yet."}</p>
      </section>
    );
  }
  const depth = (e: LeaderboardEntry) => e.views.counted?.totalUsd ?? null;
  const byCap = [...report.entries].sort((a, b) => (b.marketCapUsd ?? 0) - (a.marketCapUsd ?? 0));
  const bands = BANDS.map((b, i) => ({
    label: b.label,
    entries: byCap.filter((e) => {
      const d = depth(e);
      return d !== null && d >= (i ? BANDS[i - 1].below : 0) && d < b.below;
    }),
  }));
  bands.push({ label: "No counted depth", entries: byCap.filter((e) => depth(e) === null) });
  const most = Math.max(...bands.map((b) => b.entries.length));
  const shares = byCap.flatMap((e) => (depth(e) !== null && e.marketCapUsd ? [depth(e)! / e.marketCapUsd] : [])).sort((a, b) => a - b);
  const median = shares.length ? (shares[Math.floor((shares.length - 1) / 2)] + shares[Math.ceil((shares.length - 1) / 2)]) / 2 : null;
  return (
    <section className="examples market" aria-labelledby="market-h">
      <h2 id="market-h">The {report.entries.length} largest Solana tokens</h2>
      <p className="market-lead">
        <span className="d big">{bands[0].entries.length}</span> have under $10,000 of sell depth within 2% of the price.
      </p>
      <ol className="bands">
        {bands
          .filter((b) => b.entries.length > 0)
          .map((b) => (
            <li key={b.label}>
              <span className="band-label">{b.label}</span>
              <span className="band-bar" aria-hidden="true">
                <i style={{ width: `${(100 * b.entries.length) / most}%` }} />
              </span>
              <span className="band-n">{b.entries.length}</span>
              <span className="band-ex">
                {b.entries.slice(0, EXAMPLES).map((e, i) => (
                  <span key={e.coinId}>
                    {i > 0 && ", "}
                    <Link to={`/token/${encodeURIComponent(e.coinId)}`}>{e.symbol.toUpperCase()}</Link>
                  </span>
                ))}
                {b.entries.length > EXAMPLES && " and others"}
              </span>
            </li>
          ))}
      </ol>
      <p className="note">
        Counted sell depth, from the run of {report.takenAt.slice(0, 10)}; the largest by market cap in each band are named.
        {median !== null && <> The median token&apos;s counted depth is {pct(median, 2)} of its market cap.</>} Stablecoins,
        staked and wrapped tokens are left out.
      </p>
      <p>
        <Link to="/leaderboard">All {report.entries.length}, ranked</Link>
      </p>
      <Attribution />
    </section>
  );
}
