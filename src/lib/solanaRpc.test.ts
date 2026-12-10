import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isSignature, txStatus } from "./solanaRpc.ts";

// Solana RPC answers recorded 9 Dec 2026 (scripts/record-solana-status.ts): the finalized epoch
// info, and the statuses of a landed and a failed transaction of the wallet fixture's address and
// of a signature that is not on chain.
const rec = JSON.parse(readFileSync(new URL("../../fixtures/solana/status.json", import.meta.url), "utf8")) as {
  epoch: { absoluteSlot: number; blockHeight: number };
  statuses: { signature: string; result: { context: { slot: number }; value: ({ confirmationStatus: string } | null)[] } }[];
};
const answer =
  (patch: (r: (typeof rec.statuses)[number]["result"]) => unknown = (r) => r) =>
  async (method: string, params: unknown[]) =>
    method === "getEpochInfo" ? rec.epoch : patch(structuredClone(rec.statuses.find((s) => s.signature === (params[0] as string[])[0])!.result));
const [landed, failed, absent] = rec.statuses.map((s) => s.signature);
const height = rec.epoch.blockHeight;

describe("txStatus", () => {
  it("reads a finalized landed and failed transaction", async () => {
    expect(await txStatus(answer(), landed, null)).toEqual({ state: "landed" });
    expect((await txStatus(answer(), failed, null)).state).toBe("failed");
  });

  it("waits for finality: a confirmed status settles nothing", async () => {
    const confirmed = answer((r) => ({ ...r, value: [{ ...r.value[0], confirmationStatus: "confirmed" }] }));
    expect(await txStatus(confirmed, landed, null)).toEqual({ state: "unknown" });
    expect(await txStatus(confirmed, failed, null)).toEqual({ state: "unknown" });
  });

  it("calls a transaction not on chain expired only past its last valid height, read at the finalized slot or later", async () => {
    expect(await txStatus(answer(), absent, height - 1)).toEqual({ state: "expired" });
    expect(await txStatus(answer(), absent, height + 150)).toEqual({ state: "unknown" });
    expect(await txStatus(answer(), absent, null)).toEqual({ state: "unknown" });
    const lagging = answer((r) => ({ ...r, context: { ...r.context, slot: rec.epoch.absoluteSlot - 10 } }));
    expect(await txStatus(lagging, absent, height - 1)).toEqual({ state: "unknown" });
    // Before Agave 4.5 the lookup did not wait for complete transaction history.
    const older = answer((r) => ({ ...r, context: { ...r.context, apiVersion: "4.4.2" } }));
    expect(await txStatus(older, absent, height - 1)).toEqual({ state: "unknown" });
  });

  it("asks once more when the node has not reached the finalized slot", async () => {
    let refused = 0;
    const lagging = async (method: string, params: unknown[]) => {
      if (method === "getSignatureStatuses" && refused++ === 0) throw Object.assign(new Error("Minimum context slot has not been reached"), { code: -32016 });
      return answer()(method, params);
    };
    expect(await txStatus(lagging, absent, height - 1)).toEqual({ state: "expired" });
  });

  it("throws on a malformed answer rather than read it as not found or landed", async () => {
    await expect(txStatus(answer((r) => ({ ...r, value: [] })), absent, height - 1)).rejects.toThrow();
    await expect(txStatus(answer((r) => ({ ...r, value: [false] })), absent, height - 1)).rejects.toThrow();
    await expect(txStatus(answer((r) => ({ ...r, value: [{ confirmationStatus: "finalized" }] })), landed, null)).rejects.toThrow();
    await expect(txStatus(answer((r) => ({ ...r, context: { slot: "1" } })), absent, height - 1)).rejects.toThrow();
    await expect(txStatus(answer((r) => ({ ...r, value: [{ ...r.value[0], err: false }] })), failed, null)).rejects.toThrow();
  });
});

describe("isSignature", () => {
  it("takes base58 of exactly 64 bytes", () => {
    expect(isSignature(landed)).toBe(true);
    expect(isSignature("1".repeat(64))).toBe(true);
    expect(isSignature("2".repeat(64))).toBe(false); // decodes to fewer than 64 bytes
    expect(isSignature("0".repeat(64))).toBe(false);
  });
});
