const usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const usd2 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });

export const usd = (n: number) => (Math.abs(n) < 10 ? usd2 : usd0).format(n);

/** Fraction 0-1 to a percentage string. */
export const pct = (f: number, digits = 1) => `${(f * 100).toFixed(digits)}%`;

export const utc = (iso: string) => `${iso.slice(0, 16).replace("T", " ")} UTC`;

const usdCompact = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumSignificantDigits: 3,
});

/** $395K, $3.52M: for sentences. */
export const usdShort = (n: number) => usdCompact.format(n);
