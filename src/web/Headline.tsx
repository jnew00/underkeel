import type { ReactNode } from "react";
import { pct, usdShort } from "../lib/format.ts";
import type { Headline } from "../lib/method/headline.ts";
import type { Venue } from "../lib/method/venues.ts";

const BAND = { spread: "under 35", concentrated: "35 to 65", "single-venue": "over 65" } as const;
const d = (n: number) => <span className="d">{usdShort(n)}</span>;

/** The token page's answer, always on counted depth: what can be sold, what CoinGecko lists, and the venue it depends on. */
export function HeadlineAnswer({ name, h }: { name: string; h: Headline }) {
  const p = h.parts;
  if (!h.top || !h.dependence) {
    return (
      <section className="headline">
        <p className="lead">No venue for {name} passes our checks.</p>
        <p className="sub">
          {h.quotedUsd > 0 ? <>CoinGecko lists {d(h.quotedUsd)} of sell depth within 2% of the price, all of it on idle exchanges.</> : "CoinGecko lists no sell depth within 2% of the price."}
        </p>
      </section>
    );
  }
  return (
    <section className="headline">
      <p className="lead">
        About {d(p.countedUsd)} of {name} can be sold before the price falls 2%.
      </p>
      <p className="sub">
        CoinGecko lists {d(h.quotedUsd)}. We count {parts(h)}
        {p.idleCount > 0 && (
          <>
            ; {d(p.idleUsd)} on {p.idleCount} idle {p.idleCount === 1 ? "exchange is" : "exchanges is"} not counted
          </>
        )}
        .
      </p>
      <p className="score">
        {h.venueCount === 1 ? (
          <>
            All of it is on {venueLabel(h.top)}. Without it, nothing is left.
          </>
        ) : (
          <>
            {venueLabel(h.top, true)} holds {pct(h.dependence.topShare, 0)} of it. Without it, {d(h.survivingUsd)} is left.
          </>
        )}{" "}
        Dependence <strong>{Math.round(h.dependence.score)}</strong> of 100{" "}
        <span className={`label ${h.dependence.label}`}>{h.dependence.label}</span> ({BAND[h.dependence.label]})
      </p>
      {h.pools.volumeShare !== null && h.pools.quotedShare !== null && h.pools.quotedShare > 0 && (
        <p className="where">
          Solana pools hold {pct(h.pools.quotedShare, h.pools.quotedShare < 0.1 ? 1 : 0)} of the depth CoinGecko lists and carry{" "}
          {pct(h.pools.volumeShare, 0)} of the last 24 hours of trading.
        </p>
      )}
    </section>
  );
}

/** "$27K in Solana pools and $846K on 9 active exchanges", leaving out a part at $0. */
function parts(h: Headline): ReactNode {
  const p = h.parts;
  const pools = p.poolsUsd > 0 && <>{d(p.poolsUsd)} in Solana pools</>;
  const ex = p.activeCount > 0 && (
    <>
      {d(p.activeUsd)} on {p.activeCount} active {p.activeCount === 1 ? "exchange" : "exchanges"}
    </>
  );
  return pools && ex ? (
    <>
      {pools} and {ex}
    </>
  ) : (
    pools || ex
  );
}

// A DEX can share the token's name (Raydium on Raydium), so pools read as pools.
export function venueLabel(v: Venue, start = false) {
  return v.type === "solana_pool" ? `${start ? "The" : "the"} ${v.name} pool` : v.name;
}
