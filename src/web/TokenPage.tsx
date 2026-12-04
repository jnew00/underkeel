import { useEffect, useState } from "react";
import { COIN_ID, type PoolCheckView, type TokenReport } from "../lib/api.ts";
import { pct, usd, utc } from "../lib/format.ts";
import { headline } from "../lib/method/headline.ts";
import { disagrees, TARGET_SHORTFALL } from "../lib/method/crosscheck.ts";
import { costToSell, knockOut, presetIds, type CostToSell, type Preset } from "../lib/method/knockout.ts";
import { CP_DEPTH_SHARE_OF_RESERVE } from "../lib/method/pools.ts";
import { MAX_DEPTH_TO_VOLUME } from "../lib/method/trust.ts";
import { totalDepth, venuesInView, type DepthView, type Venue } from "../lib/method/venues.ts";
import { Attribution } from "./Attribution.tsx";
import { HeadlineAnswer } from "./Headline.tsx";
import { Link } from "./router.tsx";

const SALE_SIZES = [10_000, 100_000];

type Load = { state: "loading" } | { state: "done"; report: TokenReport } | { state: "failed" };

export function TokenPage({ id, search }: { id: string; search: URLSearchParams }) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!COIN_ID.test(id)) return;
    const ctrl = new AbortController();
    fetch(`/api/token/${encodeURIComponent(id)}`, { signal: ctrl.signal })
      .then((r) => r.json() as Promise<TokenReport>)
      .then((report) => setLoad({ state: "done", report }))
      .catch(() => {
        if (!ctrl.signal.aborted) setLoad({ state: "failed" });
      });
    return () => ctrl.abort();
  }, [id, attempt]);

  const retry = (
    <button
      type="button"
      onClick={() => {
        setLoad({ state: "loading" });
        setAttempt((n) => n + 1);
      }}
    >
      Try again
    </button>
  );
  if (!COIN_ID.test(id)) return <p>Not a CoinGecko coin ID: {id}</p>;
  if (load.state === "loading") return <p>Loading venue data…</p>;
  if (load.state === "failed") return <p>Could not reach the server. {retry}</p>;
  const res = load.report;
  if (!res.ok) {
    if (res.status === 404) return <p>No CoinGecko coin with ID “{id}”.</p>;
    return (
      <p>
        CoinGecko returned an error ({res.status || "network"}). {retry}
      </p>
    );
  }

  const view: DepthView = search.get("view") === "reported" ? "reported" : "trusted";
  const ko = new Set((search.get("ko") ?? "").split(",").filter(Boolean));

  const map = res.map;
  const reported = totalDepth(map.venues);
  const trustedVenues = venuesInView(map, "trusted");
  const trusted = totalDepth(trustedVenues);
  const trustedPart = (keep: (v: Venue) => boolean) => usd(totalDepth(trustedVenues.filter(keep)));
  const venues = venuesInView(map, view);
  const result = knockOut(venues, ko);
  const volumeTotal = venues.reduce((a, v) => a + v.volumeUsd, 0);
  const untrusted = map.venues.filter((v) => !v.trust.trusted);
  // Latest attempt per pool; res.checks is newest first.
  const checks = new Map<string, PoolCheckView>();
  for (const c of res.checks ?? []) if (!checks.has(c.pool)) checks.set(c.pool, c);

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

      <HeadlineAnswer name={map.name} h={headline(map, view)} />

      <dl className="facts">
        <dt>Market cap</dt>
        <dd>{map.marketCapUsd !== null ? usd(map.marketCapUsd) : "not reported"}</dd>
        <dt>±2% sell depth</dt>
        <dd>
          {reported > 0 ? (
            <>
              reported {usd(reported)} · trusted {usd(trusted)} · gap {usd(reported - trusted)}
              <br />
              trusted counts exchanges at {trustedPart((v) => v.type === "exchange")} as reported, Solana pools at{" "}
              {trustedPart((v) => v.depthSource === "measured")} measured through Jupiter and{" "}
              {trustedPart((v) => v.depthSource === "estimated")} estimated
            </>
          ) : (
            "depth unavailable"
          )}
        </dd>
        <dt>Data</dt>
        <dd>
          venues last read by CoinGecko {map.dataAsOf ? utc(map.dataAsOf) : "unknown"} · fetched {utc(res.fetchedAt)} ·{" "}
          {map.tickerCount} tickers over {res.pagesRead} page(s)
          {res.hitPageCap ? " (page cap reached, totals may be incomplete)" : ""}
        </dd>
      </dl>

      <p className="controls">
        Depth:{" "}
        {view === "trusted" ? <strong>trusted</strong> : <Link to={href({ view: "trusted", ko: [] })}>trusted</Link>} ·{" "}
        {view === "reported" ? <strong>reported</strong> : <Link to={href({ view: "reported", ko: [] })}>reported</Link>}
        <br />
        Knock out: <Link to={preset("largest")}>largest venue</Link> ·{" "}
        <Link to={preset("exchanges")}>all exchanges</Link> ·{" "}
        <Link to={preset("solana_pools")}>all Solana pools</Link> · <Link to={href({ ko: [] })}>reset</Link>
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
                  <td>
                    <VenueName v={v} />
                  </td>
                  <td>{v.type === "exchange" ? "Exchange" : "Solana pool"}</td>
                  <td className="num">{usd(v.sellDepthUsd)}</td>
                  <td className="num">{pct(share)}</td>
                  <td className="bar">
                    <span style={{ width: `${Math.max(share * 100, 0.5)}%` }} />
                  </td>
                  <td className="num">{v.spreadPct !== null ? `${v.spreadPct.toFixed(2)}%` : "–"}</td>
                  <td className="num">{volumeTotal > 0 ? pct(v.volumeUsd / volumeTotal) : "–"}</td>
                  <td className="flags">{flags(v, checks.get(v.id))}</td>
                  <td>
                    <Link to={toggle(v.id)}>{out ? "restore" : "knock out"}</Link>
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
      {view === "trusted" && venues.some((v) => v.type === "solana_pool") && (
        <p className="note">
          Trusted depth counts a Solana pool at its depth measured through Jupiter when a check from the last 48 hours
          converged, scaled to CoinGecko&apos;s current figure. Otherwise it counts{" "}
          {(CP_DEPTH_SHARE_OF_RESERVE * 100).toFixed(2)}% of the pool&apos;s reserve, the ±2% depth of a constant-product
          pool. CoinGecko reports 2% of reserve for every pool type, about 4× that; the estimate understates
          concentrated-liquidity pools. Exchange depth is as CoinGecko reports it, tested only against 24h volume.{" "}
          <Link to={`/method?token=${id}`}>Method</Link>
        </p>
      )}
      <Attribution />

      {checks.size > 0 && <CrossCheck checks={[...checks.values()]} venues={map.venues} />}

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

// Pools link to GeckoTerminal, CoinGecko's onchain site, by address.
function VenueName({ v }: { v: Venue }) {
  if (!v.pool) return <>{v.name}</>;
  return (
    <a href={`https://www.geckoterminal.com/solana/pools/${v.pool.address}`} target="_blank" rel="noreferrer">
      {v.name}
    </a>
  );
}

function flags(v: Venue, check?: PoolCheckView) {
  const out: string[] = [];
  if (v.depthSource === "measured") out.push(`measured through Jupiter · CoinGecko ${usd(v.reportedDepthUsd!)}`);
  else if (v.depthSource === "estimated") out.push(`estimated from reserve · CoinGecko ${usd(v.reportedDepthUsd!)}`);
  else if (check?.jupiterUsd != null && disagrees(v.sellDepthUsd, check.jupiterUsd)) out.push(`Jupiter ${usd(check.jupiterUsd)}`);
  if (v.type === "solana_pool" && !v.pool) out.push("pool not identified");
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

const CHECK_STATUS = {
  other_route: "Jupiter routed the sale through another pool",
  no_route: "no Jupiter route through this pool",
  unconverged: "no quote within 5% of the target in 7 tries",
  no_label: "DEX not quoted by Jupiter",
  error: "check failed",
} as const;

/** R7: CoinGecko's pool depth beside the depth measured from Jupiter quotes through that pool alone. */
function CrossCheck({ checks, venues }: { checks: PoolCheckView[]; venues: Venue[] }) {
  const byId = new Map(venues.map((v) => [v.id, v]));
  return (
    <details open>
      <summary>Pool depth checked against Jupiter: {checks.filter((c) => c.status === "ok").length} of {checks.length} pools</summary>
      <p className="note">
        Each pool is quoted alone on Jupiter (direct route, that DEX only). Its depth is the sale whose average rate is{" "}
        {(TARGET_SHORTFALL * 100).toFixed(2)}% below a $20 sale&apos;s, which moves a constant-product pool&apos;s price 2%.
        Both figures are shown, with the constant-product estimate from the pool&apos;s reserve; rows where CoinGecko and
        Jupiter are more than 25% apart are marked.
      </p>
      <table className="venues checks">
        <thead>
          <tr>
            <th>Pool</th>
            <th className="num">CoinGecko</th>
            <th className="num">Jupiter</th>
            <th className="num">CoinGecko ÷ Jupiter</th>
            <th className="num">{(CP_DEPTH_SHARE_OF_RESERVE * 100).toFixed(2)}% of reserve</th>
            <th>Checked</th>
          </tr>
        </thead>
        <tbody>
          {checks.map((c) => (
            <tr key={c.pool} className={c.jupiterUsd !== null && disagrees(c.reportedUsd, c.jupiterUsd) ? "flagged" : undefined}>
              <td>
                <a href={`https://www.geckoterminal.com/solana/pools/${c.pool}`} target="_blank" rel="noreferrer">
                  {byId.get(c.pool)?.name ?? `${c.pool.slice(0, 4)}…${c.pool.slice(-4)}`}
                </a>
              </td>
              <td className="num">{usd(c.reportedUsd)}</td>
              {c.status === "ok" && c.jupiterUsd !== null ? (
                <>
                  <td className="num">{usd(c.jupiterUsd)}</td>
                  <td className="num">{(c.reportedUsd / c.jupiterUsd).toFixed(2)}×</td>
                </>
              ) : (
                <td colSpan={2} className="note">
                  {CHECK_STATUS[c.status as keyof typeof CHECK_STATUS]}
                </td>
              )}
              <td className="num">{reserveEstimate(byId.get(c.pool))}</td>
              <td>{utc(c.checkedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="note">Quotes from Jupiter (jup.ag); pool data by CoinGecko.</p>
    </details>
  );
}

function reserveEstimate(v?: Venue) {
  const reserve = v?.pool?.reserveUsd;
  return reserve != null ? usd(CP_DEPTH_SHARE_OF_RESERVE * reserve) : "–";
}
