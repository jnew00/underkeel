import { useEffect, useState } from "react";
import type { TokenReport } from "../lib/api.ts";
import { pct, usdShort } from "../lib/format.ts";
import { headline, type Headline } from "../lib/method/headline.ts";
import { venuesInView } from "../lib/method/venues.ts";
import { Attribution } from "./Attribution.tsx";
import { MiniStrip } from "./DepthStrip.tsx";
import { entryHref, useLeaderboard } from "./LeaderboardPage.tsx";
import { rankEntries } from "../lib/method/leaderboard.ts";
import { Explainer } from "./Explainer.tsx";
import { Link } from "./router.tsx";
import { SearchBox } from "./SearchBox.tsx";

// Three shapes on 4 Dec 2026: spread, leaning on one exchange, held in one pool. Each label is read
// from the live dependence band, so it cannot disagree with the strip beside it.
const EXAMPLES = ["raydium", "pyth-network", "bc-token"];

function shapeOf(h: Headline) {
  if (!h.top || !h.dependence) return "";
  const where = h.top.type === "exchange" ? "one exchange" : "one Solana pool";
  if (h.dependence.label === "single-venue") return `almost all on ${where}`;
  if (h.dependence.label === "concentrated") return `leaning on ${where}`;
  return "spread across many venues";
}

// An unlabelled wallet with ~$7M over ~70 tokens in similar-sized positions (4 Dec 2026): a few
// holdings are larger than the depth left without their top venue, most are not.
const EXAMPLE_WALLET = "2UL8hbNaoErAYNePqgQYPP9yDCDRZGWbzKW4krLqkhNL";

export function Home() {
  return (
    <div className="sheet solo home">
      <div className="home-grid">
        <div className="home-intro">
          <h1 className="cartouche">Last Venue Standing</h1>
          <p className="lead">How much of a Solana token can you actually sell?</p>
          <p className="intro">
            Quoted depth overstates what you can sell. We check each venue and show what you can sell before the price falls
            2%, and what is left if one venue goes.
          </p>
          <SearchBox initial="" big />
          <Explainer />
        </div>
        <section className="examples" aria-labelledby="examples-h">
          <h2 id="examples-h">Three tokens, three shapes</h2>
          <ol>
            {EXAMPLES.map((id) => (
              <Example key={id} id={id} />
            ))}
          </ol>
          <p className="note">Counted depth, live. Each strip is one token&apos;s venues, the largest knocked out as land.</p>
          <Attribution />
        </section>
        <div className="home-more">
          <h2>Or check a wallet</h2>
          <p>
            Every holding ranked by how its exit holds up without its top venue. Paste an address on the{" "}
            <Link to="/wallet">wallet page</Link>, or open{" "}
            <Link to={`/wallet/${EXAMPLE_WALLET}`}>a wallet holding about 70 Solana tokens</Link>.
          </p>
          <Teaser />
        </div>
      </div>
    </div>
  );
}

/** The three most dependent tokens on the leaderboard (R9), counted depth. Hidden until the first run. */
function Teaser() {
  const load = useLeaderboard();
  if (load.state !== "done" || !load.report.ok) return null;
  const { entries } = load.report;
  const top = rankEntries(entries, "counted")
    .filter((e) => e.views.counted)
    .slice(0, 3);
  if (top.length === 0) return null;
  return (
    <section aria-label="Leaderboard">
      <h2>Most dependent today</h2>
      <ol className="teaser">
        {top.map((e) => {
          const l = e.views.counted!;
          return (
            <li key={e.coinId}>
              <Link to={entryHref(e, "counted")}>
                <span className="sym">{e.symbol.toUpperCase()}</span>
              </Link>
              <span className={`label ${l.label}`}>{Math.round(l.score)}</span>
              <span>
                {l.venueCount === 1 ? "all" : pct(l.topShare, 0) + " of"} <span className="d">{usdShort(l.totalUsd)}</span>{" "}
                counted depth on {l.top.name}
              </span>
            </li>
          );
        })}
      </ol>
      <p>
        <Link to="/leaderboard">All {entries.length} of the largest Solana tokens, ranked</Link>
      </p>
      <Attribution />
    </section>
  );
}

type Load = { state: "loading" } | { state: "done"; report: TokenReport } | { state: "failed" };

function Example({ id }: { id: string }) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/token/${id}`, { signal: ctrl.signal })
      .then((r) => r.json() as Promise<TokenReport>)
      .then((report) => setLoad({ state: "done", report }))
      .catch(() => {
        if (!ctrl.signal.aborted) setLoad({ state: "failed" });
      });
    return () => ctrl.abort();
  }, [id]);

  const res = load.state === "done" && load.report.ok ? load.report : null;
  const h = res ? headline(res.map, "counted") : null;
  return (
    <li>
      <p className="ex-head">
        <Link to={`/token/${id}`}>{res?.map.name ?? id}</Link> <span>{h ? shapeOf(h) : ""}</span>
      </p>
      {res && h?.top && h.dependence ? (
        <>
          <MiniStrip venues={venuesInView(res.map, "counted")} ko={new Set([h.top.id])} />
          <p className="ex-line">
            Without {h.top.name}: <span className="d">{usdShort(h.survivingUsd)}</span> of{" "}
            <span className="d">{usdShort(h.totalUsd)}</span> left, {pct(h.dependence.topShare, 0)} lost
          </p>
        </>
      ) : (
        <>
          <div className="strip mini" aria-hidden="true" />
          <p className="ex-line">{load.state === "loading" ? "Reading venues…" : "Venue data unavailable."}</p>
        </>
      )}
    </li>
  );
}
