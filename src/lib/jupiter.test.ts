import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkOrder, executeOutcome, quoteOut } from "./jupiter.ts";

// Status and body as /swap/v1/quote answered on 5 Dec 2026.
const answer = (status: number, body?: object) => vi.stubGlobal("fetch", async () => new Response(body ? JSON.stringify(body) : null, { status }));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("quoteOut", () => {
  it("is null only for Jupiter's no-route codes; any other error is a failure", async () => {
    answer(400, { error: "No routes found", errorCode: "NO_ROUTES_FOUND" });
    await expect(quoteOut("in", "out", "1")).resolves.toBeNull();
    answer(400, { error: "The token So11111111111111111111111111111111111111113 is not tradable", errorCode: "TOKEN_NOT_TRADABLE" });
    await expect(quoteOut("in", "out", "1")).resolves.toBeNull();

    // A malformed request, and a path that is not there (as a retired V1 would answer).
    answer(400, { error: "Query parameter inputMint cannot be parsed: WrongSize" });
    await expect(quoteOut("in", "out", "1")).rejects.toThrow("Jupiter 400");
    answer(404);
    await expect(quoteOut("in", "out", "1")).rejects.toThrow("Jupiter 404");
  });
});

// A /swap/v2/order answer recorded 8 Dec 2026 (scripts/record-jupiter-order.ts).
const recorded = JSON.parse(
  readFileSync(new URL("../../fixtures/jupiter/order/JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN.json", import.meta.url), "utf8"),
) as { asked: { inputMint: string; outputMint: string; amountRaw: string; taker: string }; response: Record<string, unknown> };

describe("checkOrder", () => {
  const { asked, response } = recorded;
  const changed = (patch: Record<string, unknown>) => checkOrder({ ...response, ...patch }, asked);

  it("accepts the recorded order: the mints and amount asked, the taker the only signer and payer", () => {
    const c = checkOrder(response, asked);
    expect(c.ok).toBe(true);
    if (c.ok) expect(c.decoded.keys[0]).toBe(asked.taker);
  });

  it("refuses an order for other tokens, another amount or another wallet", () => {
    expect(changed({ outputMint: asked.inputMint }).ok).toBe(false);
    expect(changed({ inAmount: "2000000" }).ok).toBe(false);
    expect(checkOrder(response, { ...asked, taker: "11111111111111111111111111111111" }).ok).toBe(false);
  });

  it("refuses an empty transaction, an errorCode, and a minimum above the expected output", () => {
    expect(changed({ transaction: "" }).ok).toBe(false);
    expect(changed({ transaction: "", errorCode: 2 })).toEqual({ ok: false, reason: "The wallet has too little SOL for the network fee." });
    expect(changed({ otherAmountThreshold: String(BigInt(response.outAmount as string) + 1n) }).ok).toBe(false);
    expect(changed({ otherAmountThreshold: "0" }).ok).toBe(false);
  });

  it("refuses a minimum lower than the order's slippage gives", () => {
    expect(changed({ otherAmountThreshold: "1" }).ok).toBe(false);
    expect(changed({ slippageBps: 5 }).ok).toBe(false);
  });

  it("refuses a durable-nonce transaction", () => {
    // The recorded transaction with its first instruction made System AdvanceNonceAccount (program 0 key set to the System program).
    const c = checkOrder(response, asked);
    if (!c.ok || !c.decoded.first) throw new Error("fixture");
    const tx = c.tx.slice();
    const keysAt = 1 + 64 + 1 + 3;
    const keyCount = tx[keysAt];
    const programAt = keysAt + 1 + 32 * keyCount + 32 + 1;
    const programKey = keysAt + 1 + 32 * tx[programAt];
    tx.fill(0, programKey, programKey + 32); // the System program's key is 32 zero bytes
    const dataLengthAt = programAt + 1 + 1 + tx[programAt + 1];
    tx.set([4, 0, 0, 0], dataLengthAt + 1);
    const transaction = btoa(String.fromCharCode(...tx));
    expect(checkOrder({ ...response, transaction }, asked)).toEqual({ ok: false, reason: "Jupiter's transaction uses a durable nonce, which this page does not sign." });
  });

  it("refuses an order whose fees someone else pays", () => {
    expect(changed({ gasless: true }).ok).toBe(false);
    expect(changed({ signatureFeePayer: "gasTzr94Pmp4Gf8vknQnqxeYxdgwFjbgdJa4msYRpnB" }).ok).toBe(false);
  });
});

describe("executeOutcome", () => {
  it("is sold only on a Success for the transaction signed here", () => {
    expect(executeOutcome(200, { status: "Success", code: 0, signature: "sig", totalOutputAmount: "195860" }, "sig")).toEqual({ state: "sold", outRaw: "195860" });
    expect(executeOutcome(200, { status: "Success", code: 0, signature: "sig" }, "sig")).toEqual({ state: "sold", outRaw: null });
    expect(executeOutcome(200, { status: "Success", code: 0, signature: "" }, "sig").state).toBe("pending");
    expect(executeOutcome(200, { status: "Success", code: 0, signature: "other" }, "sig").state).toBe("pending");
  });

  it("is failed for a transaction refused or expired unsent, pending for anything that may still land", () => {
    // Sent by Jupiter, judged expired by block height: the chain decides.
    expect(executeOutcome(200, { status: "Failed", code: -1005, error: "expired" }, "sig").state).toBe("pending");
    expect(executeOutcome(400, { error: "Invalid signed transaction", code: -2 }, "sig").state).toBe("failed");
    expect(executeOutcome(500, { error: "Invalid signed transaction", code: -2 }, "sig").state).toBe("pending");
    expect(executeOutcome(200, { status: "Failed", code: -1000, signature: "sig", error: "Failed to land" }, "sig").state).toBe("pending");
    expect(executeOutcome(500, { signature: "sig", error: "internal" }, "sig").state).toBe("pending");
    expect(executeOutcome(200, null, "sig").state).toBe("pending");
  });
});
