import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { tokenReport } from "./token.ts";

// Recorded responses for kamino; anything else is a 404. Each test uses its own mint, so the 60 s memo does not carry over.
const FX = join(import.meta.dirname, "..", "..", "fixtures", "coingecko", "tickers", "kamino");
function serve(poolsStatus: number) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: string | URL) => {
    const url = new URL(String(input));
    calls.push(url.pathname);
    if (url.pathname.endsWith("/coins/kamino/tickers")) return new Response(readFileSync(join(FX, `page-${url.searchParams.get("page")}.json`), "utf8"));
    if (url.pathname.endsWith("/pools") && poolsStatus === 200) return new Response(readFileSync(join(FX, "pools.json"), "utf8"));
    return new Response("{}", { status: url.pathname.endsWith("/pools") ? poolsStatus : 404 });
  });
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("tokenReport", () => {
  it("flags a failed pools lookup and does not keep that report; a pools 404 is no pools", async () => {
    let calls = serve(500);
    const failed = await tokenReport("k", "kamino", "mint-a");
    expect(failed.ok && failed.poolsFailed).toBe(500);
    await tokenReport("k", "kamino", "mint-a");
    expect(calls.filter((p) => p.endsWith("/tickers"))).toHaveLength(2);

    calls = serve(404);
    const none = await tokenReport("k", "kamino", "mint-b");
    expect(none.ok && none.poolsFailed).toBeUndefined();
    await tokenReport("k", "kamino", "mint-b");
    expect(calls).toHaveLength(2); // tickers and pools, once

    calls = serve(200);
    const read = await tokenReport("k", "kamino", "mint-c");
    expect(read.ok && read.map.venues.some((v) => v.pool)).toBe(true);
  });

  it("remembers a coin CoinGecko does not know for 60 s", async () => {
    const calls = serve(200);
    expect(await tokenReport("k", "no-such-coin", null)).toEqual({ ok: false, status: 404 });
    expect(await tokenReport("k", "no-such-coin", null)).toEqual({ ok: false, status: 404 });
    expect(calls).toHaveLength(1);
  });
});
