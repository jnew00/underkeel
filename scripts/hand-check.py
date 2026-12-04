# Hand check of the method (R3, R4) on the recorded ticker fixtures, written apart from
# the TypeScript so the two can be compared. Prints, for each token and both views, the
# total, largest venue, dependence score, sum of squared shares, the knock-out of the
# largest venue and the sale of $10k and $100k as a multiple of what is left.
#   python3 scripts/hand-check.py [coin-id ...]
# Counted depth keeps every pool and the active exchanges (24h volume at least their depth).
# Pools are unmatched here (no pools file is read), so it counts each at its quoted depth
# x 0.51% / 2%, the constant-product estimate.
import glob, json, math, re, sys

BASE58_UPPER = re.compile(r"^[1-9A-Z]{39,44}$")
CP_SHARE = (1 / math.sqrt(0.98) - 1) / 2  # constant-product ±2% depth as a share of reserve
POOL_SCALE = CP_SHARE / 0.02  # CoinGecko reports 2% of reserve


def tickers(coin):
    pages = sorted(glob.glob(f"fixtures/coingecko/tickers/{coin}/page-*.json"), key=lambda f: int(re.search(r"page-(\d+)", f)[1]))
    return [t for f in pages for t in json.load(open(f))["tickers"]]


def venues(coin):
    exchanges, out = {}, []
    for t in tickers(coin):
        side = "base" if t.get("coin_id") == coin else "target"
        own = t["base"] if side == "base" else t["target"]
        if len(t["base"]) <= 24 and len(t["target"]) <= 24:
            kind = "exchange"
        elif BASE58_UPPER.match(own.upper()):
            kind = "pool"
        else:
            kind = "other chain"
        depth = t.get("cost_to_move_down_usd") if side == "base" else t.get("cost_to_move_up_usd")
        if t.get("is_stale") or t.get("is_anomaly") or kind == "other chain" or not isinstance(depth, (int, float)) or depth < 0:
            continue
        volume = (t.get("converted_volume") or {}).get("usd") or 0
        if kind == "exchange":
            e = exchanges.setdefault(t["market"]["identifier"], [0.0, 0.0])
            e[0] += depth
            e[1] += volume
        else:
            out.append(("pool", f"{t['market']['identifier']}:{t['base']}/{t['target']}", depth, volume))
    out += [("exchange", k, d, v) for k, (d, v) in exchanges.items()]
    return out


def report(coin, view):
    vs = venues(coin)
    if view == "counted":
        vs = [(k, name, d * POOL_SCALE if k == "pool" else d, v) for k, name, d, v in vs if k == "pool" or (v > 0 and d <= v)]
    total = sum(d for _, _, d, _ in vs)
    kind, top, top_depth, _ = max(vs, key=lambda x: x[2])
    share = top_depth / total
    hhi = sum((d / total) ** 2 for _, _, d, _ in vs)
    surviving = total - top_depth
    label = "spread" if 100 * share < 35 else "concentrated" if 100 * share <= 65 else "single-venue"

    def sale(x):
        if surviving <= 0:
            return "no depth left"
        return f"{x / surviving:.6f}x"

    print(f"{coin} {view}: {len(vs)} venues, total {total:,.2f}")
    print(f"  largest {top} ({kind}) {top_depth:,.2f}; score 100 x {top_depth:,.2f} / {total:,.2f} = {100 * share:.4f} ({label}); sum of squares {hhi:.4f}")
    print(f"  without it {surviving:,.2f}, lost {100 * share:.2f}%; $10k: {sale(10_000)}; $100k: {sale(100_000)}")


for coin in sys.argv[1:] or ["kamino", "raydium", "pyth-network", "dogwifcoin", "jito-governance-token"]:
    for view in ("quoted", "counted"):
        report(coin, view)
