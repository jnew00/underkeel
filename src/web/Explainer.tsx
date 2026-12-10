import { usdShort } from "../lib/format.ts";
import type { Headline } from "../lib/method/headline.ts";
import { venueLabel } from "./Headline.tsx";

/** R16: four steps on how to read a token page, in the token's own numbers when `h` is given. */
export function ExplainerSteps({ name, h }: { name?: string; h?: Headline }) {
  const token = name ?? "a token";
  const top = h?.top ? venueLabel(h.top) : "its largest venue";
  return (
    <ol className="explainer-steps">
      <li>
        Each block is one place {token} trades: an exchange, or one Solana pool. Its width is the dollars you can sell
        there before the price falls 2%. CoinGecko reports each venue&apos;s depth at 2% from the price, and at no
        other distance.
      </li>
      <li>
        {h ? (
          <>
            CoinGecko quotes <span className="d">{usdShort(h.quotedUsd)}</span> in total; we count{" "}
            <span className="d">{usdShort(h.parts.countedUsd)}</span>.
          </>
        ) : (
          <>CoinGecko quotes one total; we count less.</>
        )}{" "}
        Pools count at a depth measured through Jupiter or estimated from the funds in them; exchanges count only when
        they trade at least their quoted depth in a day.
      </li>
      <li>
        Click a block to knock that venue out. It turns to land, and the line under the chart shows what is left.
      </li>
      <li>
        Your sale sets one size against Solana pools (where a wallet sells), every venue, and what is left without {top},
        with the days it takes at a tenth of each day&apos;s trading. Its slider is blue up to the pools&apos; depth and
        buff past it.
      </li>
    </ol>
  );
}

/** The steps behind a closed disclosure, for the home page. */
export function Explainer() {
  return (
    <details className="explainer">
      <summary>How to read a token page</summary>
      <ExplainerSteps />
    </details>
  );
}
