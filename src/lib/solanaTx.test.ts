import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readLookupTables } from "./solanaRpc.ts";
import { base58, decodeTx, fromBase58, fromBase64, LIGHTHOUSE, parseMessage, sameBytes, toBase64, verifySignature, walletChange, withSignature, type ParsedMessage } from "./solanaTx.ts";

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

describe("walletChange", () => {
  const reviewed = decodeTx(fromBase64(fixture.response.transaction)).message;
  const u16 = (n: number) => (n < 0x80 ? [n] : n < 0x4000 ? [(n & 0x7f) | 0x80, n >> 7] : [(n & 0x7f) | 0x80, ((n >> 7) & 0x7f) | 0x80, n >> 14]);
  const key = (k: string) => Array.from(fromBase58(k)!);
  const serialize = (p: ParsedMessage) =>
    Uint8Array.from([
      ...(p.version === 0 ? [0x80] : []),
      ...p.header,
      ...u16(p.keys.length),
      ...p.keys.flatMap(key),
      ...key(p.blockhash),
      ...u16(p.instructions.length),
      ...p.instructions.flatMap((ix) => [ix.program, ...u16(ix.accounts.length), ...ix.accounts, ...u16(ix.data.length), ...ix.data]),
      ...(p.version === 0 ? [...u16(p.lookups.length), ...p.lookups.flatMap((t) => [...key(t.table), ...u16(t.writable.length), ...t.writable, ...u16(t.readonly.length), ...t.readonly])] : []),
    ]);
  /** The reviewed message with a new read-only program key appended, as a wallet adds one: address table slots move up by one. */
  const withProgram = (program: string, accounts: number[], data: number[]) => {
    const p = parseMessage(reviewed);
    const n = p.keys.length;
    const shift = (a: number) => (a >= n ? a + 1 : a);
    return {
      ...p,
      header: [p.header[0], p.header[1], p.header[2] + 1] as ParsedMessage["header"],
      keys: [...p.keys, program],
      instructions: [...p.instructions.map((ix) => ({ ...ix, accounts: ix.accounts.map(shift) })), { program: n, accounts, data: Uint8Array.from(data) }],
    };
  };

  it("reads the recorded order back byte for byte", () => {
    expect(sameBytes(serialize(parseMessage(reviewed)), reviewed)).toBe(true);
    expect(walletChange(reviewed, reviewed)).toBeNull();
  });

  it("accepts the reviewed instructions with a Lighthouse assertion appended", () => {
    const signed = serialize(withProgram(LIGHTHOUSE, [0], [9, 1, 2, 3]));
    expect(sameBytes(signed, reviewed)).toBe(false);
    expect(decodeTx(Uint8Array.from([1, ...new Array(64).fill(0), ...signed])).message).toEqual(signed);
    expect(walletChange(reviewed, signed)).toBeNull();
  });

  it("refuses a Lighthouse memory write, which the payer funds", () => {
    expect(walletChange(reviewed, serialize(withProgram(LIGHTHOUSE, [0], [0, 1, 2, 3])))).toBe("added Lighthouse instructions that are not checks");
  });

  it("accepts a raised compute unit limit, and refuses a raised unit price", () => {
    const p = parseMessage(reviewed);
    const budget = (tag: number) => p.instructions.findIndex((ix) => p.keys[ix.program] === "ComputeBudget111111111111111111111111111111" && ix.data[0] === tag);
    expect(budget(2)).toBeGreaterThanOrEqual(0);
    expect(budget(3)).toBeGreaterThanOrEqual(0);
    const setData = (i: number, data: Uint8Array) => serialize({ ...p, instructions: p.instructions.map((ix, j) => (j === i ? { ...ix, data } : ix)) });
    const limit = new Uint8Array(5);
    limit[0] = 2;
    new DataView(limit.buffer).setUint32(1, 1_400_000, true);
    expect(walletChange(reviewed, setData(budget(2), limit))).toBeNull();
    new DataView(limit.buffer).setUint32(1, 1_400_001, true);
    expect(walletChange(reviewed, setData(budget(2), limit))).toBe("changed the transaction (compute budget instructions)");
    const price = p.instructions[budget(3)].data.slice();
    const view = new DataView(price.buffer, 1, 8);
    view.setBigUint64(0, view.getBigUint64(0, true) + 1n, true);
    expect(walletChange(reviewed, setData(budget(3), price))).toBe("raised the transaction's priority fee");
  });

  it("refuses an added writable account", () => {
    const p = withProgram(LIGHTHOUSE, [0], [9, 1]);
    expect(walletChange(reviewed, serialize({ ...p, header: [p.header[0], p.header[1], p.header[2] - 1] }))).toBe("changed which accounts the transaction writes to");
  });

  it("refuses any other added instruction, and names its program", () => {
    const signed = serialize(withProgram("11111111111111111111111111111111", [0, 1], [2, 0, 0, 0]));
    expect(walletChange(reviewed, signed)).toBe("changed the transaction (System instructions)");
  });

  it("refuses a changed instruction, a changed blockhash and a changed fee payer", () => {
    const p = parseMessage(reviewed);
    const last = p.instructions.length - 1;
    const data = serialize({ ...p, instructions: p.instructions.map((ix, i) => (i === last ? { ...ix, data: Uint8Array.from([...ix.data].map((b, j) => (j === 0 ? b ^ 1 : b))) } : ix)) });
    expect(walletChange(reviewed, data)).toMatch(/^changed the transaction \(/);
    expect(walletChange(reviewed, serialize({ ...p, blockhash: p.keys[1] }))).toBe("changed the transaction's blockhash");
    expect(walletChange(reviewed, serialize({ ...p, keys: [p.keys[1], p.keys[0], ...p.keys.slice(2)] }))).toBe("changed who signs or pays");
  });

  it("compares accounts named through a lookup table by address, given the table", () => {
    const recorded = JSON.parse(readFileSync(new URL("../../fixtures/solana/lookup-tables.json", import.meta.url), "utf8"));
    const tables = readLookupTables(recorded.addresses, recorded.answer);
    const p = parseMessage(reviewed);
    const n = p.keys.length;
    const writableLoaded = p.lookups.reduce((sum, t) => sum + t.writable.length, 0);
    // A read-only table account an instruction uses, named instead as a read-only static key (the last one), as a wallet's compiler may.
    let loaded = n + writableLoaded;
    let pick: { t: number; k: number; index: number } | null = null;
    p.lookups.forEach((t, ti) =>
      t.readonly.forEach((_, k) => {
        const index = loaded++;
        if (!pick && p.instructions.some((ix) => ix.accounts.includes(index))) pick = { t: ti, k, index };
      }),
    );
    expect(pick).not.toBeNull();
    const { t, k, index } = pick!;
    const address = tables[p.lookups[t].table][p.lookups[t].readonly[k]];
    const remap = (a: number) => (a < n ? a : a === index ? n : a < index ? a + 1 : a);
    const moved = serialize({
      ...p,
      header: [p.header[0], p.header[1], p.header[2] + 1],
      keys: [...p.keys, address],
      instructions: p.instructions.map((ix) => ({ ...ix, program: remap(ix.program), accounts: ix.accounts.map(remap) })),
      lookups: p.lookups.map((l, ti) => (ti === t ? { ...l, readonly: l.readonly.filter((_, j) => j !== k) } : l)),
    });
    expect(walletChange(reviewed, moved)).toMatch(/^changed /);
    expect(walletChange(reviewed, moved, tables)).toBeNull();
  });

  it("compares accounts by address, and refuses a reviewed account turned writable", () => {
    const p = parseMessage(reviewed);
    const n = p.keys.length;
    const edge = n - p.header[2]; // the first read-only unsigned key
    const used = p.instructions.flatMap((ix) => ix.accounts).find((a) => a >= edge && a < n)!;
    expect(used).toBeDefined();
    // Swap a read-only account an instruction uses onto the edge: the same transaction, other indexes.
    const swap = (a: number) => (a === used ? edge : a === edge ? used : a);
    const keys = p.keys.map((_, i) => p.keys[swap(i)]);
    const instructions = p.instructions.map((ix) => ({ ...ix, program: swap(ix.program), accounts: ix.accounts.map(swap) }));
    expect(walletChange(reviewed, serialize({ ...p, keys, instructions }))).toBeNull();
    const writable = serialize({ ...p, keys, instructions, header: [p.header[0], p.header[1], p.header[2] - 1] });
    expect(walletChange(reviewed, writable)).toBe("changed which accounts the transaction writes to");
  });
});
