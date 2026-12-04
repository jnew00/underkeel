import { usdShort } from "../lib/format.ts";
import type { Headline } from "../lib/method/headline.ts";
import { venueLabel } from "./Headline.tsx";

/**
 * R16: four steps on how to read a token page, in the token's own numbers when `h` is given.
 * Open on the home page; closed under the token page's headline, so it stays out of a returning reader's way.
 */
export function Explainer({ name, h, open = false }: { name?: string; h?: Headline; open?: boolean }) {
  const token = name ?? "a token";
  const top = h?.top ? venueLabel(h.top) : "its largest venue";
  return (
    <details className="explainer" open={open}>
      <summary>How to read this</summary>
      <ol>
        <li>
          Each block in the chart is one place {token} trades: an exchange, or one Solana pool. Its width is the dollars you
          can sell there before the price falls 2%.
        </li>
        <li>
          {h ? (
            <>
              CoinGecko lists <span className="d">{usdShort(h.quotedUsd)}</span> in total. We count{" "}
              <span className="d">{usdShort(h.parts.countedUsd)}</span>:
            </>
          ) : (
            <>CoinGecko lists one total. We count less:</>
          )}{" "}
          Solana pools at the depth we measured through Jupiter or estimated from the funds in the pool, and only exchanges
          that trade at least their listed depth in a day.
        </li>
        <li>
          The position check compares a sale with all counted depth, with Solana pools alone, and with what is left without{" "}
          {top}. Above 1×, the sale is larger than the depth and we give no price.
        </li>
        <li>Knock out a venue to test {token} without it. The removed venue turns to land, and the total shows what is left.</li>
      </ol>
    </details>
  );
}
