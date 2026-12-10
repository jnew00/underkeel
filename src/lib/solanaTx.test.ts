import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { base58, decodeTx, fromBase64, sameBytes, toBase64, verifySignature, withSignature } from "./solanaTx.ts";

// A /swap/v2/order answer recorded 8 Dec 2026: 1 JUP to USDC, taken by the wallet fixture's address.
const fixture = JSON.parse(
  readFileSync(new URL("../../fixtures/jupiter/order/JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN.json", import.meta.url), "utf8"),
) as { asked: { taker: string }; response: { transaction: string } };

describe("base58", () => {
  it("encodes leading zero bytes as 1s", () => {
    expect(base58(new Uint8Array(32))).toBe("11111111111111111111111111111111"); // the System Program
    expect(base58(Uint8Array.from([0, 0, 1]))).toBe("112");
  });
});

describe("decodeTx", () => {
  const tx = fromBase64(fixture.response.transaction);

  it("reads Jupiter's order transaction: v0, one unsigned signature, the taker paying", () => {
    const d = decodeTx(tx);
    expect(d.version).toBe(0);
    expect(d.requiredSignatures).toBe(1);
    expect(d.signatures).toHaveLength(1);
    expect(d.signatures[0].every((b) => b === 0)).toBe(true);
    expect(d.keys[0]).toBe(fixture.asked.taker);
    expect(sameBytes(d.message, tx.subarray(1 + 64))).toBe(true);
  });

  it("round-trips base64 and refuses a cut transaction", () => {
    expect(toBase64(tx)).toBe(fixture.response.transaction);
    expect(() => decodeTx(tx.subarray(0, 100))).toThrow();
  });

  it("refuses a message whose signer count is not the signatures sent", () => {
    const changed = tx.slice();
    changed[1 + 64 + 1] = 2; // the header's required signatures, after the v0 prefix
    expect(() => decodeTx(changed)).toThrow();
  });

  it("refuses a malformed envelope: an overlong length, a cut message, bytes after it, a read-only payer", () => {
    const keysAt = 1 + 64 + 1 + 3; // the static key count, after the v0 prefix and the header
    const overlong = new Uint8Array(tx.length + 1);
    overlong.set(tx.subarray(0, keysAt));
    overlong[keysAt] = tx[keysAt] | 0x80;
    overlong[keysAt + 1] = 0;
    overlong.set(tx.subarray(keysAt + 1), keysAt + 2);
    expect(() => decodeTx(overlong)).toThrow("non-canonical");
    const keyCount = tx[keysAt];
    expect(() => decodeTx(tx.subarray(0, keysAt + 1 + 32 * keyCount))).toThrow();
    expect(() => decodeTx(Uint8Array.from([...tx, 0]))).toThrow("bytes after");
    const readonlyPayer = tx.slice();
    readonlyPayer[1 + 64 + 2] = 1; // read-only signed accounts: 1 of 1
    expect(() => decodeTx(readonlyPayer)).toThrow("header");
  });

  it("refuses an instruction whose program is not one of the static keys", () => {
    const keysAt = 1 + 64 + 1 + 3;
    const keyCount = tx[keysAt];
    const firstProgram = keysAt + 1 + 32 * keyCount + 32 + 1; // after the keys, the blockhash and the instruction count
    const changed = tx.slice();
    changed[firstProgram] = keyCount;
    expect(() => decodeTx(changed)).toThrow("program index");
  });

  it("hands back copies, so changing the transaction afterwards does not change the decoded message", () => {
    const copy = tx.slice();
    const d = decodeTx(copy);
    copy[copy.length - 1] ^= 1;
    expect(sameBytes(d.message, tx.subarray(1 + 64))).toBe(true);
  });
});

describe("verifySignature", () => {
  it("accepts the key's signature of the message, and nothing else", async () => {
    const message = decodeTx(fromBase64(fixture.response.transaction)).message;
    type Key = Parameters<typeof crypto.subtle.sign>[1];
    const { publicKey, privateKey } = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as unknown as { publicKey: Key; privateKey: Key };
    const raw = new Uint8Array(await crypto.subtle.exportKey("raw", publicKey));
    const sig = new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, privateKey, message as Uint8Array<ArrayBuffer>));
    expect(await verifySignature(raw, sig, message)).toBe(true);
    const other = message.slice();
    other[other.length - 1] ^= 1;
    expect(await verifySignature(raw, sig, other)).toBe(false);
    expect(decodeTx(withSignature(sig, message)).signatures[0]).toEqual(sig);
  });
});
