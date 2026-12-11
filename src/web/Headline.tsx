import { pct, usdShort } from "../lib/format.ts";
import type { Headline } from "../lib/method/headline.ts";
import type { Venue, VenueMap } from "../lib/method/venues.ts";
import { Hazard } from "./Hazard.tsx";

const d = (n: number) => <span className="d">{usdShort(n)}</span>;

const WHY_2 = "CoinGecko reports each venue's depth at 2% from the price, and at no other distance.";
// As on the leaderboard: above this share of estimated pool depth, the figure is marked.
const MOSTLY = 0.5;

/**
 * The token panel, always on counted depth: what can be sold, the venue it leans on and what is
 * left without it. The quoted-to-counted ladder is in the side panel.
 */
export function HeadlineAnswer({
  name,
  h,
  knocked,
  unlisted,
  marketCapUsd,
  poolsFailed = false,
}: {
  name: string;
  h: Headline;
  knocked: boolean;
  marketCapUsd: number | null;
  unlisted?: VenueMap["unlisted"];
  /** CoinGecko's pool list did not load: pools are estimated from their tickers, without their Jupiter checks. */
  poolsFailed?: boolean;
}) {
  const p = h.parts;
  const failedLine = poolsFailed && (
    <p className="quoted-line">
      CoinGecko&apos;s list of {name}&apos;s Solana pools did not load, so each pool is estimated from its ticker, without its Jupiter
      checks. Reload to try again.
    </p>
  );
  if (!h.top || !h.dependence) {
    return (
      <section className="headline" aria-labelledby="token-h">
        <h2 id="token-h" className="kicker">
          The token
        </h2>
        <p className="lead">No venue for {name} passes our checks.</p>
        <p className="quoted-line">
          {h.quotedUsd > 0 ? <>CoinGecko quotes {d(h.quotedUsd)}, all of it on idle exchanges.</> : "CoinGecko quotes no sell depth within 2% of the price."}
        </p>
        {failedLine}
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
  const cap = marketCapUsd !== null && marketCapUsd > 0 ? marketCapUsd : null;
  return (
    <section className="headline" aria-labelledby="token-h">
      <h2 id="token-h" className="kicker">
        The token
      </h2>
      <p className="hero-fig">
        <span className="d big">{usdShort(p.countedUsd)}</span>
        <span className="k">
          of {name} sells before the price falls <abbr title={WHY_2}>2%</abbr>
          {knocked && ", with every venue"}
        </span>
      </p>
      {poolsFailed ? (
        failedLine
      ) : (
        !unlisted &&
        p.estimatedUsd > MOSTLY * p.countedUsd && (
          <p className="quoted-line">Mostly estimated from pool reserves, not yet measured through Jupiter; it can be several times off.</p>
        )
      )}
      <dl className="stats">
        {!unlisted && p.activeUsd > 0 && (
          <div>
            <dd>{d(p.poolsUsd)}</dd>
            <dt>in Solana pools, where a wallet sells; the rest needs an exchange account</dt>
          </div>
        )}
        <div>
          <dd>{left}</dd>
          <dt>
            left without {venueLabel(h.top)}
            {h.venueCount > 1 && <>, which holds {pct(h.dependence.topShare, 0)}</>}{" "}
            <span className={`label ${h.dependence.label}`} title={`Dependence ${h.dependence.score.toFixed(1)} of 100: the largest venue's share of counted depth`}>
              {h.dependence.label}
            </span>
          </dt>
        </div>
        {cap !== null && (
          <div>
            <dd>
              <span className="d">{pct(p.countedUsd / cap, 2)}</span>
            </dd>
            <dt>of its {usdShort(cap)} market cap</dt>
          </div>
        )}
      </dl>
      {unlisted && (
        <p className="quoted-line">
          No CoinGecko coin page, so no exchange is read: estimated from the reserves of its Solana pools against SOL, USDC or USDT.
        </p>
      )}
    </section>
  );
}

// A DEX can share the token's name (Raydium on Raydium), so pools read as pools.
export function venueLabel(v: Venue, start = false) {
  return v.type === "solana_pool" ? `${start ? "The" : "the"} ${v.name} pool` : v.name;
}
