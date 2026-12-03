import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Attribution } from "@/components/Attribution";
import { getTickers } from "@/lib/coingecko/cached";
import { pct, usd, utc } from "@/lib/format";
import { dependence } from "@/lib/method/dependence";
import { costToSell, knockOut, presetIds, type CostToSell, type Preset } from "@/lib/method/knockout";
import { MAX_DEPTH_TO_VOLUME } from "@/lib/method/trust";
import { buildVenueMap, totalDepth, venuesInView, type DepthView, type Venue } from "@/lib/method/venues";

const COIN_ID = /^[a-z0-9-]{1,100}$/;
const SALE_SIZES = [10_000, 100_000];

export default function Page(props: PageProps<"/token/[id]">) {
  return (
    <Suspense fallback={<p>Loading venue data…</p>}>
      <TokenView params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

type Search = Record<string, string | string[] | undefined>;

async function TokenView({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Search> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!COIN_ID.test(id)) notFound();

  const view: DepthView = sp.view === "reported" ? "reported" : "trusted";
  const ko = new Set(String(sp.ko ?? "").split(",").filter(Boolean));

  const res = await getTickers(id);
  if (!res.ok) {
    if (res.status === 404) notFound();
    return <p>CoinGecko returned an error ({res.status || "network"}). Try again in a minute.</p>;
  }

  const map = buildVenueMap(id, res.all.name, res.all.tickers);
  const reported = totalDepth(map.venues);
  const trustedVenues = venuesInView(map, "trusted");
  const trusted = totalDepth(trustedVenues);
  const venues = venuesInView(map, view);
  const dep = dependence(venues);
  const result = knockOut(venues, ko);
  const volumeTotal = venues.reduce((a, v) => a + v.volumeUsd, 0);
  const untrusted = map.venues.filter((v) => !v.trust.trusted);

  const href = (next: { view?: DepthView; ko?: string[] }) => {
    const q = new URLSearchParams();
    const v = next.view ?? view;
    if (v !== "trusted") q.set("view", v);
    const k = next.ko ?? [...ko];
    if (k.length) q.set("ko", k.join(","));
    const s = q.toString();
    return `/token/${id}${s ? `?${s}` : ""}`;
  };
  const toggle = (vid: string) => href({ ko: ko.has(vid) ? [...ko].filter((x) => x !== vid) : [...ko, vid] });
  const preset = (p: Preset) => href({ ko: presetIds(venues, p) });

  return (
    <>
      <h1>
        {map.name} <small>{id}</small>
      </h1>

      <dl className="facts">
        <dt>Market cap</dt>
        <dd>{map.marketCapUsd !== null ? usd(map.marketCapUsd) : "not reported"}</dd>
        <dt>±2% sell depth</dt>
        <dd>
          {reported > 0 ? (
            <>
              reported {usd(reported)} · trusted {usd(trusted)} · gap {usd(reported - trusted)} (
              {pct((reported - trusted) / reported)} of reported depth fails the trust rule)
            </>
          ) : (
            "depth unavailable"
          )}
        </dd>
        <dt>Dependence score ({view})</dt>
        <dd>
          {dep ? (
            <>
              <strong>{Math.round(dep.score)}</strong> {dep.label}: {venueName(venues, dep.topVenueId)} holds{" "}
              {pct(dep.topShare)} · sum of squared shares {dep.hhi.toFixed(3)}
            </>
          ) : (
            "depth unavailable"
          )}
        </dd>
        <dt>Data</dt>
        <dd>
          venues last read by CoinGecko {map.dataAsOf ? utc(map.dataAsOf) : "unknown"} · fetched {utc(res.fetchedAt)} ·{" "}
          {map.tickerCount} tickers over {res.all.pagesRead} page(s)
          {res.all.hitPageCap ? " (page cap reached, totals may be incomplete)" : ""}
        </dd>
      </dl>

      <p className="controls">
        Depth:{" "}
        {view === "trusted" ? <strong>trusted</strong> : <Link href={href({ view: "trusted", ko: [] })}>trusted</Link>} ·{" "}
        {view === "reported" ? <strong>reported</strong> : <Link href={href({ view: "reported", ko: [] })}>reported</Link>}
        <br />
        Knock out: <Link href={preset("largest")}>largest venue</Link> ·{" "}
        <Link href={preset("exchanges")}>all exchanges</Link> ·{" "}
        <Link href={preset("solana_dexs")}>all Solana DEXs</Link> · <Link href={href({ ko: [] })}>reset</Link>
      </p>

      {venues.length === 0 ? (
        <p className="result">
          Depth unavailable: no counted ticker in the {view} view reports a ±2% depth figure. See the excluded tickers
          below.
        </p>
      ) : (
        <div className="result">
          <p>
            Surviving depth <strong>{usd(result.survivingUsd)}</strong> of {usd(result.totalUsd)}
            {result.removedIds.length > 0 && result.fractionLost !== null && (
              <>
                {" "}
                · lost <strong>{pct(result.fractionLost)}</strong> with {result.removedIds.length} venue(s) knocked out
              </>
            )}
          </p>
          <ul>
            {SALE_SIZES.map((size) => (
              <li key={size}>{saleLine(costToSell(size, result.survivingUsd))}</li>
            ))}
          </ul>
          <p className="note">Static what-if: in practice some liquidity would move to the surviving venues.</p>
        </div>
      )}

      {venues.length > 0 && (
        <table className="venues">
          <thead>
            <tr>
              <th>Venue</th>
              <th>Type</th>
              <th className="num">Sell depth</th>
              <th className="num">Share</th>
              <th></th>
              <th className="num">Spread</th>
              <th className="num">Volume share</th>
              <th>Flags</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {venues.map((v) => {
              const share = v.sellDepthUsd / result.totalUsd;
              const out = ko.has(v.id);
              return (
                <tr key={v.id} className={out ? "out" : undefined}>
                  <td>{v.name}</td>
                  <td>{v.type === "exchange" ? "Exchange" : "Solana DEX"}</td>
                  <td className="num">{usd(v.sellDepthUsd)}</td>
                  <td className="num">{pct(share)}</td>
                  <td className="bar">
                    <span style={{ width: `${Math.max(share * 100, 0.5)}%` }} />
                  </td>
                  <td className="num">{v.spreadPct !== null ? `${v.spreadPct.toFixed(2)}%` : "–"}</td>
                  <td className="num">{volumeTotal > 0 ? pct(v.volumeUsd / volumeTotal) : "–"}</td>
                  <td>{flags(v)}</td>
                  <td>
                    <Link href={toggle(v.id)}>{out ? "restore" : "knock out"}</Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2}>Total ({venues.length} venues)</td>
              <td className="num">{usd(result.totalUsd)}</td>
              <td colSpan={6}></td>
            </tr>
          </tfoot>
        </table>
      )}
      <Attribution />

      {untrusted.length > 0 && (
        <details>
          <summary>
            Left out of trusted depth: {untrusted.length} venue(s), {usd(totalDepth(untrusted))}
          </summary>
          <p className="note">
            A venue counts toward trusted depth when its reported sell depth is no more than {MAX_DEPTH_TO_VOLUME}× its
            24h volume. CoinGecko returns no trust score for these tickers, so volume is the only test.
          </p>
          <table className="venues">
            <thead>
              <tr>
                <th>Venue</th>
                <th className="num">Sell depth</th>
                <th className="num">24h volume</th>
                <th>Reason</th>
              </tr>
            </thead>
            <tbody>
              {untrusted.map((v) => (
                <tr key={v.id}>
                  <td>{v.name}</td>
                  <td className="num">{usd(v.sellDepthUsd)}</td>
                  <td className="num">{usd(v.volumeUsd)}</td>
                  <td>
                    {!v.trust.trusted && v.trust.reason === "no_volume"
                      ? "no 24h volume"
                      : `depth is ${v.depthToVolume!.toFixed(1)}× 24h volume`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}

      {map.excluded.length > 0 && (
        <details>
          <summary>Excluded tickers: {map.excluded.length} (stale, anomalous, another chain, or no depth figure)</summary>
          <table className="venues">
            <thead>
              <tr>
                <th>Venue</th>
                <th>Pair</th>
                <th>Reason</th>
                <th className="num">Sell depth</th>
                <th className="num">24h volume</th>
              </tr>
            </thead>
            <tbody>
              {map.excluded.map((e, i) => (
                <tr key={i}>
                  <td>{e.venueName}</td>
                  <td>{e.pair}</td>
                  <td>{e.reasons.map((r) => REASON[r]).join(", ")}</td>
                  <td className="num">{e.sellDepthUsd !== null ? usd(e.sellDepthUsd) : "–"}</td>
                  <td className="num">{usd(e.volumeUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Attribution />
        </details>
      )}
    </>
  );
}

const REASON = { stale: "stale", anomaly: "anomaly", other_chain: "other chain", no_depth: "no depth figure" } as const;

function venueName(venues: Venue[], id: string) {
  return venues.find((v) => v.id === id)?.name ?? id;
}

function flags(v: Venue) {
  const out: string[] = [];
  if (v.pairs.length > 1) out.push(`${v.pairs.length} pairs`);
  if (!v.trust.trusted) {
    out.push(v.trust.reason === "no_volume" ? "no 24h volume" : `depth ${v.depthToVolume!.toFixed(1)}× volume`);
  }
  return out.join(" · ");
}

function saleLine(c: CostToSell) {
  const size = usd(c.sizeUsd);
  if (c.kind === "estimate") return `Selling ${size}: about ${c.impactPct.toFixed(2)}% price impact (estimate)`;
  if (c.kind === "exceeds") return `Selling ${size}: exceeds the 2% depth by ${c.multiple.toFixed(1)}×, no price estimate`;
  return `Selling ${size}: no depth left`;
}
