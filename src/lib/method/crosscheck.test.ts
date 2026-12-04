import { describe, expect, it } from "vitest";
import { jupiterFixtures } from "../../test/fixtures.ts";
import type { Quoter } from "../jupiter.ts";
import { checkPool, disagrees, TARGET_SHORTFALL } from "./crosscheck.ts";

const fixtures = jupiterFixtures();

describe("checkPool on recorded Jupiter quotes", () => {
  it.each(fixtures.map((f) => [`${f.coin} ${f.pool}`, f] as const))("%s", async (_, f) => {
    let i = 0;
    const replay: Quoter = async (inputMint, outputMint, amount, dexes) => {
      const call = f.calls[i++];
      expect({ inputMint, outputMint, amount: amount.toString(), dexes }).toEqual({
        inputMint: call.inputMint,
        outputMint: call.outputMint,
        amount: call.amount,
        dexes: call.dexes,
      });
      return call.response;
    };
    const result = await checkPool(f.input, replay);
    expect(result).toEqual(f.result);
    expect(i).toBe(f.calls.length);

    if (result.status === "ok") {
      // The answer rests on a real quote near the target: its rate is within 10% of 1.005% below the $20 sale's.
      const rate = (k: number) => Number(f.calls[k].response!.outAmount) / Number(f.calls[k].amount);
      const shortfalls = f.calls.slice(1).map((_, k) => 1 - rate(k + 1) / rate(0));
      expect(shortfalls.some((s) => Math.abs(s - TARGET_SHORTFALL) <= 0.1 * TARGET_SHORTFALL)).toBe(true);
      // Every quote went through the pool alone.
      for (const c of f.calls) expect(c.response!.routePlan.every((p) => p.swapInfo.ammKey === f.input.pool)).toBe(true);
    }
  });

  it("covers at least one measured pool", () => {
    expect(fixtures.some((f) => f.result.status === "ok")).toBe(true);
  });
});

describe("disagrees", () => {
  it("is true beyond 25% apart either way", () => {
    expect(disagrees(125, 100)).toBe(false);
    expect(disagrees(126, 100)).toBe(true);
    expect(disagrees(100, 126)).toBe(true);
  });
});
