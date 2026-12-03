#!/usr/bin/env python3
"""
Last Venue Standing: second probe.

The first probe showed depth figures on almost every ticker, but the biggest
"venues" by reported depth were small exchanges. This one records, per venue:
reported sell depth, 24h volume, trust score and spread, so the PRD can define
which depth to trust. It also lists DEX tickers beside pool reserves.

About 40 read-only calls. Writes lvs_trust_results.json next to this file.
The key comes from CG_API_KEY or 1Password, and is never printed or stored.

    python3 lvs_trust_probe.py
"""

import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import datetime, timezone

BASE = "https://pro-api.coingecko.com/api/v3"
HEADER = "x-cg-pro-api-key"
OP_REFERENCES = ["op://dev/Coingecko/main", "op://dev/Coingecko/credential",
                 "op://dev/Coingecko/api key", "op://dev/Coingecko/password"]
COINS = ["jupiter-exchange-solana", "bonk", "dogwifcoin", "pyth-network",
         "jito-governance-token", "raydium", "drift-protocol", "kamino", "popcat", "orca"]


def load_key():
    key = os.environ.get("CG_API_KEY", "").strip()
    if key:
        return key
    for ref in OP_REFERENCES:
        try:
            out = subprocess.run(["op", "read", ref], capture_output=True, text=True, timeout=90)
        except FileNotFoundError:
            break
        except subprocess.TimeoutExpired:
            continue
        if out.returncode == 0 and out.stdout.strip():
            return out.stdout.strip()
    return None


def get(key, path, params=None):
    url = BASE + path + ("?" + urllib.parse.urlencode(params) if params else "")
    req = urllib.request.Request(url, headers={HEADER: key, "accept": "application/json"})
    for attempt in range(4):
        time.sleep(0.25)
        try:
            with urllib.request.urlopen(req, timeout=40) as resp:
                return resp.status, json.loads(resp.read().decode("utf-8", "replace"))
        except urllib.error.HTTPError as e:
            if e.code == 429 and attempt < 3:
                time.sleep(8 * (attempt + 1))
                continue
            return e.code, e.read().decode("utf-8", "replace")[:200]
        except Exception as e:
            if attempt < 3:
                time.sleep(3)
                continue
            return 0, f"{type(e).__name__}: {e}"
    return 0, "no response"


def is_dex(t):
    return len(str(t.get("base", ""))) > 15 or len(str(t.get("target", ""))) > 15


def f(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return 0.0


def top_share(venues, keep):
    rows = [v for v in venues if keep(v)]
    total = sum(v["sell_depth_usd"] for v in rows)
    if not total:
        return None
    top = max(rows, key=lambda v: v["sell_depth_usd"])
    return {"venues": len(rows), "total_sell_depth_usd": round(total),
            "top_venue": top["venue"], "top_share": round(top["sell_depth_usd"] / total, 4)}


def probe(key, coin):
    tickers = []
    for page in range(1, 7):
        status, body = get(key, f"/coins/{coin}/tickers",
                           {"depth": "true", "order": "volume_desc", "page": page})
        if status != 200 or not isinstance(body, dict):
            if page == 1:
                return {"coin": coin, "status": status, "error": str(body)[:200]}
            break
        batch = body.get("tickers", [])
        tickers.extend(batch)
        if len(batch) < 100:
            break

    agg = defaultdict(lambda: {"sell_depth_usd": 0.0, "buy_depth_usd": 0.0, "volume_usd": 0.0,
                               "tickers": 0, "trust": set(), "spreads": [], "flagged": 0})
    dex_rows = []
    for t in tickers:
        m = t.get("market") or {}
        kind = "dex" if is_dex(t) else "cex"
        a = agg[(m.get("identifier", "?"), m.get("name", "?"), kind)]
        a["tickers"] += 1
        if t.get("is_stale") or t.get("is_anomaly"):
            a["flagged"] += 1
            continue
        a["sell_depth_usd"] += f(t.get("cost_to_move_down_usd"))
        a["buy_depth_usd"] += f(t.get("cost_to_move_up_usd"))
        a["volume_usd"] += f((t.get("converted_volume") or {}).get("usd"))
        a["trust"].add(str(t.get("trust_score")))
        if t.get("bid_ask_spread_percentage") is not None:
            a["spreads"].append(f(t.get("bid_ask_spread_percentage")))
        if kind == "dex":
            dex_rows.append({
                "venue": m.get("identifier"), "base": str(t.get("base"))[:12], "target": str(t.get("target"))[:12],
                "sell_depth_usd": round(f(t.get("cost_to_move_down_usd"))),
                "volume_usd": round(f((t.get("converted_volume") or {}).get("usd"))),
                "trust": t.get("trust_score"),
            })

    venues = []
    for (ident, name, kind), a in agg.items():
        vol = a["volume_usd"]
        venues.append({
            "venue": ident, "name": name, "type": kind, "tickers": a["tickers"], "flagged": a["flagged"],
            "sell_depth_usd": round(a["sell_depth_usd"]), "buy_depth_usd": round(a["buy_depth_usd"]),
            "volume_usd": round(vol), "trust": sorted(a["trust"]),
            "median_spread_pct": round(sorted(a["spreads"])[len(a["spreads"]) // 2], 4) if a["spreads"] else None,
            "depth_to_volume": round(a["sell_depth_usd"] / vol, 3) if vol else None,
        })
    venues.sort(key=lambda v: -v["sell_depth_usd"])
    by_volume = sorted(venues, key=lambda v: -v["volume_usd"])

    green = lambda v: v["trust"] == ["green"]
    sane = lambda v: green(v) and v["volume_usd"] > 0 and v["sell_depth_usd"] <= v["volume_usd"]
    out = {
        "coin": coin, "status": 200, "tickers": len(tickers),
        "regimes": {
            "all_venues": top_share(venues, lambda v: True),
            "green_trust_only": top_share(venues, green),
            "green_and_depth_at_most_24h_volume": top_share(venues, sane),
        },
        "trust_mix": {},
        "top_by_depth": venues[:12],
        "top_by_volume": [{k: v[k] for k in ("venue", "type", "volume_usd", "sell_depth_usd", "trust")} for v in by_volume[:8]],
        "dex_tickers": sorted(dex_rows, key=lambda r: -r["sell_depth_usd"])[:8],
    }
    for v in venues:
        k = "/".join(v["trust"]) or "none"
        out["trust_mix"].setdefault(k, {"venues": 0, "sell_depth_usd": 0, "volume_usd": 0})
        out["trust_mix"][k]["venues"] += 1
        out["trust_mix"][k]["sell_depth_usd"] += v["sell_depth_usd"]
        out["trust_mix"][k]["volume_usd"] += v["volume_usd"]

    # pools, to set beside the DEX tickers
    status, body = get(key, f"/coins/{coin}", {"localization": "false", "tickers": "false",
                       "market_data": "false", "community_data": "false", "developer_data": "false"})
    mint = (body.get("platforms") or {}).get("solana") if status == 200 and isinstance(body, dict) else None
    out["solana_mint"] = mint
    if mint:
        status, body = get(key, f"/onchain/networks/solana/tokens/{mint}/pools", {"page": 1})
        if status == 200 and isinstance(body, dict):
            out["top_pools"] = [{
                "name": (p.get("attributes") or {}).get("name"),
                "dex": ((((p.get("relationships") or {}).get("dex") or {}).get("data")) or {}).get("id"),
                "reserve_in_usd": round(f((p.get("attributes") or {}).get("reserve_in_usd"))),
                "formula_sell_depth_usd": round(0.0051 * f((p.get("attributes") or {}).get("reserve_in_usd"))),
                "volume_h24_usd": round(f(((p.get("attributes") or {}).get("volume_usd") or {}).get("h24"))),
            } for p in body.get("data", [])[:8]]
    return out


def main():
    key = load_key()
    if not key:
        print("No API key. Set CG_API_KEY, or check the field name with: op item get Coingecko --vault dev", file=sys.stderr)
        sys.exit(1)
    results = {"run_at": datetime.now(timezone.utc).isoformat(), "coins": []}
    for coin in COINS:
        r = probe(key, coin)
        results["coins"].append(r)
        if r.get("status") != 200:
            print(f"{coin}: status {r.get('status')} {r.get('error', '')[:80]}")
            continue
        print(f"\n{coin}  ({r['tickers']} tickers)")
        for label, reg in r["regimes"].items():
            if reg:
                print(f"  {label:36s} {reg['venues']:>3} venues  ${reg['total_sell_depth_usd']:>12,}  top {reg['top_venue']} {reg['top_share']:.0%}")
            else:
                print(f"  {label:36s} none")
        for v in r["top_by_depth"][:5]:
            print(f"    {v['venue'][:22]:22s} {v['type']} depth ${v['sell_depth_usd']:>11,} vol ${v['volume_usd']:>13,} trust {','.join(v['trust'])}")
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "lvs_trust_results.json")
    with open(path, "w") as fh:
        json.dump(results, fh, indent=2)
    print(f"\nDone. Results in {path} (no key inside).")


if __name__ == "__main__":
    main()
