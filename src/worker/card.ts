// Share card (R11): a 1200×630 PNG for link previews: the token's sell depth against its market cap,
// then its depth strip in one knock-out state.
import { render } from "@cf-wasm/og/workerd";
import { pct, usdShort, utc } from "../lib/format.ts";
import { headline } from "../lib/method/headline.ts";
import { knockOut } from "../lib/method/knockout.ts";
import { withChecks } from "../lib/method/pools.ts";
import { layout } from "../lib/method/strip.ts";
import { venuesInView, type DepthView } from "../lib/method/venues.ts";
import { recentChecks } from "./checks.ts";
import { mintOf } from "./search.ts";
import { tokenReport } from "./token.ts";

const W = 1200;
const H = 630;
const INK = "#1b2a3a";
const INK_MUTE = "#5b6b7a";
const BUFF = "#f2e8cf";
const WATER = "#d6ecf3";
const WATER_2 = "#eaf5f9";
const HAZARD = "#b0127a";
const RULE = "#9fb3c3";
/** Strip width inside the page margin, the sheet's border and padding, and the strip's own border. */
const STRIP_W = W - 2 * 40 - 2 * 1 - 2 * 48 - 2 * 2;

// Cards change with the 60 s token report; keep each 10 minutes per isolate.
const TTL_MS = 600_000;
const MAX_ENTRIES = 20;
const memo = new Map<string, { at: number; png: Uint8Array<ArrayBuffer> }>();

const FONTS = [
  { file: "source-sans-3-latin-400-normal.woff", name: "Source Sans 3", weight: 400, style: "normal" },
  { file: "source-sans-3-latin-600-normal.woff", name: "Source Sans 3", weight: 600, style: "normal" },
  { file: "source-sans-3-latin-600-italic.woff", name: "Source Sans 3", weight: 600, style: "italic" },
  { file: "source-serif-4-latin-600-normal.woff", name: "Source Serif 4", weight: 600, style: "normal" },
] as const;
let fonts: Promise<{ name: string; weight: 400 | 600; style: "normal" | "italic"; data: ArrayBuffer }[]> | null = null;

function loadFonts(env: Env, origin: string) {
  fonts ??= Promise.all(
    FONTS.map(async (f) => {
      const res = await env.ASSETS.fetch(new URL(`/fonts/card/${f.file}`, origin));
      if (!res.ok) throw new Error(`card font ${f.file}: ${res.status}`);
      return { name: f.name, weight: f.weight, style: f.style, data: await res.arrayBuffer() };
    }),
  ).catch((e) => {
    fonts = null;
    throw e;
  });
  return fonts;
}

type Style = Record<string, string | number>;
type Child = Node | string | false | null | undefined;
interface Node {
  type: string;
  key: null;
  props: { style: Style; children: (Node | string)[] };
}
/** A satori element without JSX: block elements are flex boxes. */
const h = (type: string, style: Style, ...children: Child[]): Node => ({
  type,
  key: null,
  props: { style: { display: "flex", ...style }, children: children.filter((c): c is Node | string => !!c) },
});

/** `degraded`: drawn without the pools (the lookup failed), so not to be cached. */
export type Card = { ok: true; png: Uint8Array<ArrayBuffer>; degraded?: boolean } | { ok: false; status: number };

/** The card for /token/{id}?view=&ko=; with nothing knocked out, the largest venue is. */
export async function shareCard(env: Env, origin: string, id: string, view: DepthView, ko: string[]): Promise<Card> {
  // Keyed by the request, so a kept card costs no CoinGecko call.
  const key = `${id}|${view}|${[...ko].sort().join(",")}`;
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return { ok: true, png: hit.png };

  let mint: string | null = null;
  try {
    mint = await mintOf(env, id);
  } catch {
    // No mint means no pool addresses; the venue map still works.
  }
  const report = await tokenReport(env.CG_API_KEY, id, mint, { quick: true });
  if (!report.ok) return { ok: false, status: report.status };
  const map = withChecks(report.map, (await recentChecks(env, [id])).get(id) ?? []);
  const venues = venuesInView(map, view);
  const h0 = headline(map, view);
  const chosen = ko.filter((k) => venues.some((v) => v.id === k)).sort();
  const removed = chosen.length > 0 ? chosen : h0.top ? [h0.top.id] : [];

  const result = knockOut(venues, removed);
  const gone = venues.filter((v) => removed.includes(v.id));
  const who =
    chosen.length === 0
      ? `Without ${gone[0]?.name}, its largest venue`
      : `Without ${names(gone.map((v) => v.name))}`;
  const depthLabel = `${view} sell depth within 2% of the price`;

  const cap = map.marketCapUsd;
  // A view whose venues all quote $0 has no strip to draw (its widths would be 0 ÷ 0).
  const body =
    venues.length === 0 || result.totalUsd <= 0
      ? [h("div", { marginTop: 40, fontSize: 34 }, `No ${depthLabel}.`)]
      : [
          // The lead is depth against market cap; the knock-out is the stress test under it.
          h(
            "div",
            { marginTop: 14, alignItems: "baseline" },
            h("div", { fontSize: 72, fontWeight: 600, fontStyle: "italic", lineHeight: 1.1 }, usdShort(result.totalUsd)),
            h("div", { marginLeft: 16, fontSize: 32 }, `of ${depthLabel}`),
          ),
          cap !== null &&
            cap > 0 &&
            h(
              "div",
              { marginTop: 4, fontSize: 32, alignItems: "baseline" },
              "That is ",
              h("div", { margin: "0 8px", fontWeight: 600, fontStyle: "italic" }, pct(result.totalUsd / cap, 2)),
              ` of its ${usdShort(cap)} market cap.`,
            ),
          h(
            "div",
            { marginTop: 14, fontSize: 24, alignItems: "center", color: INK },
            result.fractionLost === null
              ? `${who}: no ${view} depth to lose`
              : `${who}: ${usdShort(result.survivingUsd)} left, ${pct(result.fractionLost, 0)} lost`,
            h0.dependence &&
              h(
                "div",
                {
                  marginLeft: 18,
                  padding: "2px 10px",
                  border: `1.5px solid ${h0.dependence.label === "spread" ? INK : HAZARD}`,
                  color: h0.dependence.label === "spread" ? INK : HAZARD,
                  fontSize: 20,
                  fontWeight: 600,
                },
                `Dependence ${Math.round(h0.dependence.score)}, ${h0.dependence.label}`,
              ),
          ),
          strip(venues, new Set(removed)),
        ];

  const tree = h(
    "div",
    { width: W, height: H, padding: 40, background: BUFF, fontFamily: "Source Sans 3", color: INK },
    h(
      "div",
      { flex: 1, flexDirection: "column", padding: "36px 48px 30px", background: "#ffffff", border: `1px solid ${RULE}` },
      h(
        "div",
        { justifyContent: "space-between", alignItems: "center" },
        h(
          "div",
          { padding: 3, border: `1.5px solid ${INK}` },
          h(
            "div",
            { padding: "4px 16px", border: `1px solid ${INK}`, fontFamily: "Source Serif 4", fontWeight: 600, fontSize: 26 },
            "Underkeel",
          ),
        ),
        h("div", { fontSize: 20, color: INK_MUTE }, `Read ${utc(report.fetchedAt)}`),
      ),
      h("div", { marginTop: 22, fontSize: 44, fontWeight: 600, lineHeight: 1.1 }, map.name),
      ...body,
      h(
        "div",
        { marginTop: "auto", justifyContent: "space-between", fontSize: 19, color: INK_MUTE },
        h("div", {}, `${new URL(origin).host}/token/${id}`),
        h("div", { color: INK, fontWeight: 600, textDecoration: "underline" }, "Data by Coingecko API"),
      ),
    ),
  );

  const png = (await render(tree, { width: W, height: H, fonts: await loadFonts(env, origin) }).asPng()).image;
  // A card drawn without the pools (the lookup failed) is not kept.
  if (report.poolsFailed !== undefined) return { ok: true, png, degraded: true };
  memo.delete(key);
  memo.set(key, { at: Date.now(), png });
  if (memo.size > MAX_ENTRIES) memo.delete(memo.keys().next().value!);
  return { ok: true, png };
}

/** "A", "A and B", "A, B and C", "A, B and 4 more". */
function names(xs: string[]) {
  if (xs.length <= 1) return xs[0] ?? "";
  const head = xs.length > 3 ? [...xs.slice(0, 2), `${xs.length - 2} more`] : xs;
  return `${head.slice(0, -1).join(", ")} and ${head.at(-1)}`;
}

/** The token page's strip: knocked-out venues as land on the left, the rest as water. */
function strip(venues: Parameters<typeof layout>[0], removed: Set<string>) {
  const { total, all } = layout(venues, removed);
  return h(
    "div",
    { marginTop: 22, height: 96, border: `2px solid ${INK}`, background: WATER, overflow: "hidden" },
    ...all.map((c, i) => {
      const w = (c.usd / total) * STRIP_W;
      const label = `${c.name} ${pct(c.usd / total, 0)}`;
      const shore = !c.land && i > 0 && all[i - 1].land;
      return h(
        "div",
        {
          width: w,
          height: "100%",
          flexDirection: "column",
          justifyContent: "flex-end",
          overflow: "hidden",
          borderLeft: i === 0 ? "none" : `${shore ? 2 : 1}px solid ${shore ? INK : RULE}`,
          ...(c.land
            ? { background: BUFF, border: `3px solid ${HAZARD}`, color: HAZARD }
            : c.type === "solana_pool"
              ? { backgroundColor: WATER_2, backgroundImage: `radial-gradient(circle, ${RULE} 1.2px, transparent 1.6px)`, backgroundSize: "9px 9px" }
              : { background: WATER }),
        },
        w >= label.length * 10 + 16 &&
          h("div", { padding: "0 8px 8px", fontSize: 19, fontWeight: 600, whiteSpace: "nowrap" }, label),
      );
    }),
  );
}
