import { pct, usdShort } from "../lib/format.ts";
import type { Headline } from "../lib/method/headline.ts";
import type { Venue, VenueMap } from "../lib/method/venues.ts";
import { Hazard } from "./Hazard.tsx";

const d = (n: number) => <span className="d">{usdShort(n)}</span>;

/**
 * The token page's answer, always on counted depth, in three lines: what can be sold, the venue it
 * leans on and what is left without it, and how much of CoinGecko's quote counts.
 */
export function HeadlineAnswer({
  name,
  h,
  knocked,
  unlisted,
}: {
  name: string;
  h: Headline;
  knocked: boolean;
  unlisted?: VenueMap["unlisted"];
}) {
  const p = h.parts;
  if (!h.top || !h.dependence) {
    return (
      <section className="headline">
        <p className="lead">No venue for {name} passes our checks.</p>
        <p className="quoted-line">
          {h.quotedUsd > 0 ? <>CoinGecko quotes {d(h.quotedUsd)}, all of it on idle exchanges.</> : "CoinGecko quotes no sell depth within 2% of the price."}
        </p>
      </section>
    );
  }
  const single = h.dependence.label === "single-venue";
  const left = single ? (
    <span className="hazard-fig">
      <Hazard /> {h.survivingUsd > 0 ? d(h.survivingUsd) : "nothing"}
    </span>
  ) : (
    d(h.survivingUsd)
  );
  return (
    <section className="headline">
      <p className="lead">
        {knocked ? "With every venue, about " : "About "}
        <span className="d big">{usdShort(p.countedUsd)}</span> of {name} can be sold before the price falls 2%.
      </p>
      <p className="top-line">
        {h.venueCount === 1 ? (
          <>
            All of it is on {venueLabel(h.top)}. Without it, {left} is left.
          </>
        ) : (
          <>
            {venueLabel(h.top, true)} holds <span className="d">{pct(h.dependence.topShare, 0)}</span> of it. Without it,{" "}
            {left} is left.
          </>
        )}{" "}
        <span className={`label ${h.dependence.label}`} title={`Dependence ${h.dependence.score.toFixed(1)} of 100: the largest venue's share of counted depth`}>
          {h.dependence.label}
        </span>
      </p>
      {unlisted ? (
        <p className="quoted-line">
          CoinGecko has no coin page for {name}, so no exchange is read. The figure is an estimate from the reserves of its
          Solana pools against SOL, USDC or USDT; no pool here is measured through Jupiter.
        </p>
      ) : (
        h.quotedUsd > 0 && (
          <p className="quoted-line">
            CoinGecko quotes {d(h.quotedUsd)}; {pct(p.countedUsd / h.quotedUsd, 0)} of it counts.
          </p>
        )
      )}
      <p className="quoted-line">Why 2%: it is the one depth CoinGecko reports for every venue.</p>
    </section>
  );
}

// A DEX can share the token's name (Raydium on Raydium), so pools read as pools.
export function venueLabel(v: Venue, start = false) {
  return v.type === "solana_pool" ? `${start ? "The" : "the"} ${v.name} pool` : v.name;
}
