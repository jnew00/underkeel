const usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const usd2 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });

/** Whole dollars; cents under $10; "<$1" for a positive amount under a dollar. */
export const usd = (n: number) => (n > 0 && n < 1 ? "<$1" : (Math.abs(n) < 10 ? usd2 : usd0).format(n));

/** Fraction 0-1 to a percentage string; a positive share too small to show reads "<0.1%". */
export const pct = (f: number, digits = 1) => {
  const floor = 10 ** -digits;
  return f > 0 && f * 100 < floor ? `<${floor}%` : `${(f * 100).toFixed(digits)}%`;
};

/** A multiple: 7.6×, or 183× from 10 up. */
export const times = (r: number) => `${r >= 10 ? Math.round(r).toLocaleString("en-US") : r.toFixed(1)}×`;

export const utc = (iso: string) => `${iso.slice(0, 16).replace("T", " ")} UTC`;

const usdCompact = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumSignificantDigits: 3,
});

/** $395K, $3.52M: for sentences. "<$1" for a positive amount under a dollar. */
export const usdShort = (n: number) => (n > 0 && n < 1 ? "<$1" : usdCompact.format(n));

/** Days to sell, rounded up: "under a day", "3 days", "over a year". */
/** Days at the participation rate, in hours under a day: "under a day" said nothing for most sales. */
export const timeToSell = (d: number) => {
  const h = d * 24;
  if (h < 1) return "under an hour";
  if (h < 24) return `${Math.ceil(h)} hour${Math.ceil(h) === 1 ? "" : "s"}`;
  return days(d);
};
export const days = (d: number) => (d < 1 ? "under a day" : d > 365 ? "over a year" : `${Math.ceil(d).toLocaleString("en-US")} day${Math.ceil(d) === 1 ? "" : "s"}`);

/**
 * A token, pool or DEX name as on-chain metadata gives it, which anyone can set: control and
 * invisible characters out, whitespace collapsed, cut to `max` characters. It is shown on pages
 * and sent to agents (MCP), where a long name with line breaks could pass for instructions.
 */
export function cleanLabel(s: string | null | undefined, max = 60): string {
  const flat = (s ?? "").replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ").replace(/\s+/g, " ").trim();
  const chars = [...flat];
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : flat;
}
