import { pct, usdShort } from "../lib/format.ts";
import { HEADLINE_SALE_USD, type Headline } from "../lib/method/headline.ts";
import type { Venue } from "../lib/method/venues.ts";

const BAND = { spread: "under 35", concentrated: "35 to 65", "single-venue": "over 65" } as const;

export function HeadlineAnswer({ name, h }: { name: string; h: Headline }) {
  const scope = h.view;
  return (
    <section className="headline">
      {h.top && h.dependence ? (
        <>
          {h.venueCount === 1 ? (
            <>
              <p className="lead">
                All of {name}&apos;s {scope} sell depth is on {venueLabel(h.top)}.
              </p>
              <p>If it went away, there would be nothing left to sell into within 2% of the price.</p>
            </>
          ) : (
            <>
              <p className="lead">
                If {venueLabel(h.top)} went away, {name} would lose {pct(h.dependence.topShare, 0)} of its {scope} sell
                depth.
              </p>
              <p>
                {usdShort(h.survivingUsd)} of {usdShort(h.totalUsd)} would be left. {saleSentence(h)}
              </p>
            </>
          )}
          <p className="score">
            Dependence score <strong>{Math.round(h.dependence.score)}</strong> of 100:{" "}
            <span className={`label ${h.dependence.label}`}>{h.dependence.label}</span> ({BAND[h.dependence.label]}) · sum
            of squared shares {h.dependence.hhi.toFixed(3)}
          </p>
        </>
      ) : (
        <p className="lead">
          No {scope} venue reports a ±2% sell depth for {name}.
        </p>
      )}
      {h.untrusted && (
        <p>
          {pct(h.untrusted.fractionOfReported, 0)} of the {usdShort(h.reportedUsd)}{" "}
          CoinGecko reports is on venues whose order books are bigger than a whole day of their trading, so trusted depth
          leaves it out. {h.untrusted.largest.sellDepthUsd > h.untrusted.totalUsd / 2 ? "Most of that is on" : "The largest part is on"}{" "}
          {venueLabel(h.untrusted.largest)}: {usdShort(h.untrusted.largest.sellDepthUsd)} shown,{" "}
          {h.untrusted.largest.depthToVolume !== null
            ? `${ratio(h.untrusted.largest.depthToVolume)}× its 24h volume.`
            : "with no trading in the last 24h."}
        </p>
      )}
    </section>
  );
}

// A DEX can share the token's name (Raydium on Raydium), so DEXs read as their pools.
function venueLabel(v: Venue) {
  return v.type === "solana_dex" ? `the ${v.name} pools` : v.name;
}

const ratio = (r: number) => (r >= 10 ? Math.round(r).toLocaleString("en-US") : r.toFixed(1));

function saleSentence(h: Headline) {
  const size = usdShort(HEADLINE_SALE_USD);
  const s = h.sale;
  if (s.kind === "estimate") {
    return `Selling ${size} into that would push the price down about ${s.impactPct.toFixed(s.impactPct < 1 ? 2 : 1)}%.`;
  }
  if (s.kind === "exceeds") {
    return `A ${size} sale would be ${s.multiple.toFixed(1)}× everything left within 2% of the price.`;
  }
  return "";
}
