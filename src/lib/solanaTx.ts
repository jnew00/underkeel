// Just enough of Solana's transaction wire format to check a transaction before a wallet signs
// it: who must sign and who pays (solana.com/developers/docs/core/transactions). A transaction is
// a compact-u16 count of signatures, 64 bytes each, then the message. A v0 message starts with
// 0x80 (a legacy one has no prefix), then a 3-byte header whose first byte is the number of
// required signatures, then a compact-u16 count of static account keys, 32 bytes each. The first
// static key is the fee payer, and the first `requiredSignatures` keys are the signers.

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function base58(bytes: Uint8Array): string {
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  const digits: number[] = [];
  for (const b of bytes) {
    let carry = b;
    for (let j = 0; j < digits.length; j++) {
      carry += digits[j] << 8;
      digits[j] = carry % 58;
      carry = (carry / 58) | 0;
    }
    while (carry) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }
  return "1".repeat(zeros) + digits.reverse().map((d) => BASE58[d]).join("");
}

/** Base58 to bytes; null for a character outside the alphabet. */
export function fromBase58(s: string): Uint8Array | null {
  let zeros = 0;
  while (zeros < s.length && s[zeros] === "1") zeros++;
  const bytes: number[] = [];
  for (const ch of s) {
    let carry = BASE58.indexOf(ch);
    if (carry < 0) return null;
    for (let j = 0; j < bytes.length; j++) {
      carry += bytes[j] * 58;
      bytes[j] = carry & 0xff;
      carry >>= 8;
    }
    while (carry) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  return Uint8Array.from([...new Array(zeros).fill(0), ...bytes.reverse()]);
}

export const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export interface DecodedTx {
  version: "legacy" | 0;
  signatures: Uint8Array[];
  /** The message: what each signature signs. A copy, not a view of the transaction's bytes. */
  message: Uint8Array;
  requiredSignatures: number;
  /** Static account keys, base58; the first is the fee payer. */
  keys: string[];
  /** The fee payer's public key bytes (a copy). */
  payerKey: Uint8Array;
  /** The first instruction's program (base58) and data, if any. */
  first: { program: string; data: Uint8Array } | null;
}

/**
 * Decodes a serialized transaction and checks that the whole of it is well formed: canonical
 * compact-u16 lengths, a v0 or legacy message, the header, the static keys, the blockhash, every
 * instruction, v0's address table lookups, and nothing after them. The fee payer must be a
 * writable signer. Throws on anything else.
 */
export function decodeTx(tx: Uint8Array): DecodedTx {
  let at = 0;
  const need = (n: number) => {
    if (n < 0 || at + n > tx.length) throw new Error("transaction too short");
  };
  const u8 = () => {
    need(1);
    return tx[at++];
  };
  // compact-u16: 7 bits a byte, low first, at most 3 bytes; a longer form than needed is refused.
  const compactU16 = () => {
    let value = 0;
    for (let i = 0; i < 3; i++) {
      const b = u8();
      if (i > 0 && b === 0) throw new Error("non-canonical compact-u16");
      value |= (b & 0x7f) << (7 * i);
      if (!(b & 0x80)) {
        if (value > 0xffff) throw new Error("compact-u16 out of range");
        return value;
      }
    }
    throw new Error("bad compact-u16");
  };
  const skip = (n: number) => {
    need(n);
    at += n;
  };
  const count = compactU16();
  const signatures: Uint8Array[] = [];
  for (let i = 0; i < count; i++) {
    need(64);
    signatures.push(tx.slice(at, at + 64));
    at += 64;
  }
  const messageAt = at;
  let version: DecodedTx["version"] = "legacy";
  need(1);
  if (tx[at] & 0x80) {
    if ((tx[at] & 0x7f) !== 0) throw new Error(`transaction version ${tx[at] & 0x7f}`);
    version = 0;
    at++;
  }
  const requiredSignatures = u8();
  const readonlySigned = u8();
  const readonlyUnsigned = u8();
  const keyCount = compactU16();
  const keys: string[] = [];
  const keyAt = at;
  for (let i = 0; i < keyCount; i++) {
    need(32);
    keys.push(base58(tx.subarray(at, at + 32)));
    at += 32;
  }
  if (requiredSignatures === 0 || requiredSignatures !== count || requiredSignatures > keyCount) throw new Error("signature count does not match the message");
  // The fee payer (the first signer) must be writable: read-only signers are the last ones.
  if (readonlySigned >= requiredSignatures || readonlyUnsigned > keyCount - requiredSignatures) throw new Error("bad message header");
  skip(32); // recent blockhash
  const instructions = compactU16();
  let highestAccount = -1;
  let first: { program: number; data: Uint8Array } | null = null;
  for (let i = 0; i < instructions; i++) {
    // A program is always a static key; an account may also come from an address table.
    const program = u8();
    if (program >= keyCount) throw new Error("program index out of range");
    const accounts = compactU16();
    for (let j = 0; j < accounts; j++) highestAccount = Math.max(highestAccount, u8());
    const dataLength = compactU16();
    if (i === 0) first = { program, data: tx.slice(at, at + dataLength) };
    skip(dataLength);
  }
  let looked = 0;
  if (version === 0) {
    const lookups = compactU16();
    for (let i = 0; i < lookups; i++) {
      skip(32); // table address
      const writable = compactU16();
      skip(writable);
      const readonly = compactU16();
      skip(readonly);
      looked += writable + readonly;
    }
  }
  if (highestAccount >= keyCount + looked) throw new Error("account index out of range");
  if (at !== tx.length) throw new Error("bytes after the message");
  return {
    version,
    signatures,
    message: tx.slice(messageAt),
    requiredSignatures,
    keys,
    payerKey: tx.slice(keyAt, keyAt + 32),
    first: first && { program: keys[first.program], data: first.data },
  };
}

/** A transaction of one signature: the signature, then the message. */
export function withSignature(signature: Uint8Array, message: Uint8Array): Uint8Array {
  const out = new Uint8Array(1 + 64 + message.length);
  out[0] = 1;
  out.set(signature, 1);
  out.set(message, 65);
  return out;
}

/** Whether `signature` is `publicKey`'s Ed25519 signature of `message` (WebCrypto). Throws where the browser has no Ed25519. */
export async function verifySignature(publicKey: Uint8Array, signature: Uint8Array, message: Uint8Array): Promise<boolean> {
  const key = await crypto.subtle.importKey("raw", new Uint8Array(publicKey), { name: "Ed25519" }, false, ["verify"]);
  return crypto.subtle.verify({ name: "Ed25519" }, key, new Uint8Array(signature), new Uint8Array(message));
}

export const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Lighthouse (github.com/Jac0xb/lighthouse): instructions Phantom may append to a transaction
 * before it signs (docs.phantom.com/developer-powertools/lighthouse). Phantom 26.43 checks its own
 * additions the same way: only Lighthouse and compute budget instructions may differ.
 */
export const LIGHTHOUSE = "L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95";
const COMPUTE_BUDGET = "ComputeBudget111111111111111111111111111111";
const MAX_COMPUTE_UNITS = 1_400_000;
/**
 * A Lighthouse instruction's first byte is its Borsh enum tag (programs/lighthouse/src/instruction.rs):
 * 0 MemoryWrite and 1 MemoryClose take the payer as a writable signer and fund or close an account;
 * 2 to 17 are assertions, which read accounts and fail the transaction when a check does not hold.
 */
const isAssertion = (data: Uint8Array) => data.length > 0 && data[0] >= 2 && data[0] <= 17;
const u32 = (d: Uint8Array) => (d.length === 5 ? new DataView(d.buffer, d.byteOffset + 1, 4).getUint32(0, true) : null);
const u64 = (d: Uint8Array) => (d.length === 9 ? new DataView(d.buffer, d.byteOffset + 1, 8).getBigUint64(0, true) : null);
/** The compute unit price a message sets (SetComputeUnitPrice, tag 3), in micro-lamports; 0 when none. */
const unitPrice = (ixs: { program: string; data: Uint8Array }[]) =>
  ixs.filter((ix) => ix.program === COMPUTE_BUDGET && ix.data[0] === 3).reduce((max, ix) => ((u64(ix.data) ?? 0n) > max ? u64(ix.data)! : max), 0n);
const PROGRAM_NAMES: Record<string, string> = {
  [LIGHTHOUSE]: "Lighthouse",
  [COMPUTE_BUDGET]: "compute budget",
  "11111111111111111111111111111111": "System",
  TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA: "Token",
  ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL: "Associated Token",
};

export interface ParsedMessage {
  version: "legacy" | 0;
  header: [number, number, number];
  keys: string[];
  blockhash: string;
  instructions: { program: number; accounts: number[]; data: Uint8Array }[];
  lookups: { table: string; writable: number[]; readonly: number[] }[];
}

/** Reads a message decodeTx has already checked: its keys, instructions and address table lookups. */
export function parseMessage(m: Uint8Array): ParsedMessage {
  let at = 0;
  const u8 = () => {
    if (at >= m.length) throw new Error("message too short");
    return m[at++];
  };
  const compactU16 = () => {
    let value = 0;
    for (let i = 0; i < 3; i++) {
      const b = u8();
      value |= (b & 0x7f) << (7 * i);
      if (!(b & 0x80)) return value;
    }
    throw new Error("bad compact-u16");
  };
  const bytes = (n: number) => {
    if (at + n > m.length) throw new Error("message too short");
    at += n;
    return m.subarray(at - n, at);
  };
  let version: ParsedMessage["version"] = "legacy";
  if (m[0] & 0x80) {
    version = 0;
    at++;
  }
  const header: ParsedMessage["header"] = [u8(), u8(), u8()];
  const keys = Array.from({ length: compactU16() }, () => base58(bytes(32)));
  const blockhash = base58(bytes(32));
  const instructions = Array.from({ length: compactU16() }, () => {
    const program = u8();
    const accounts = Array.from({ length: compactU16() }, u8);
    return { program, accounts, data: bytes(compactU16()).slice() };
  });
  const lookups =
    version === 0
      ? Array.from({ length: compactU16() }, () => ({
          table: base58(bytes(32)),
          writable: Array.from(bytes(compactU16())),
          readonly: Array.from(bytes(compactU16())),
        }))
      : [];
  return { version, header, keys, blockhash, instructions, lookups };
}

/** The lookup tables these messages name. */
export const lookupTableAddresses = (...messages: Uint8Array[]) => [...new Set(messages.flatMap((m) => parseMessage(m).lookups.map((t) => t.table)))];

/** Addresses held by lookup tables, in slot order, by table. */
export type LookupTables = Readonly<Record<string, readonly string[]>>;

/**
 * Every account a message can name (static keys, then each table's writable and read-only slots),
 * by address, or by table and slot when the table's addresses are not given, with whether it is writable.
 */
function accountsOf(p: ParsedMessage, tables: LookupTables = {}) {
  const [signers, readonlySigned, readonlyUnsigned] = p.header;
  const n = p.keys.length;
  const accounts = p.keys.map((k, i) => ({ id: k, writable: i < signers ? i < signers - readonlySigned : i < n - readonlyUnsigned }));
  const id = (table: string, i: number) => tables[table]?.[i] ?? `${table}#${i}`;
  for (const t of p.lookups) for (const i of t.writable) accounts.push({ id: id(t.table, i), writable: true });
  for (const t of p.lookups) for (const i of t.readonly) accounts.push({ id: id(t.table, i), writable: false });
  return accounts;
}

/** Each instruction with one comparable string: its program, every account with its writability, and its data. */
function instructionsOf(p: ParsedMessage, tables?: LookupTables) {
  const accounts = accountsOf(p, tables);
  return p.instructions.map((ix) => ({
    program: p.keys[ix.program],
    accounts: ix.accounts.length,
    data: ix.data,
    key: `${p.keys[ix.program]}|${ix.accounts.map((a) => `${accounts[a]?.id}:${accounts[a]?.writable ? "w" : "r"}`).join(",")}|${Array.from(ix.data).join(".")}`,
  }));
}

/**
 * Null when the message a wallet signed is the reviewed one with nothing changed but what Phantom
 * adds: Lighthouse assertions, and compute budget instructions that set no higher unit price.
 * The version, signers, fee payer and blockhash are the same; every other reviewed instruction
 * is there unchanged and in order (same program, same accounts with the same writability, same
 * data); every reviewed account keeps its writability, and any account added is read-only.
 * Accounts are compared by address when `tables` gives the lookup tables' addresses: a wallet that
 * compiles the message again may name an account through another table or slot, or as a static key.
 * Otherwise what the wallet changed, for the page to say.
 */
export function walletChange(reviewed: Uint8Array, signed: Uint8Array, tables?: LookupTables): string | null {
  const a = parseMessage(reviewed);
  const b = parseMessage(signed);
  if (a.version !== b.version) return "changed the transaction's version";
  if (a.header[0] !== b.header[0] || a.keys[0] !== b.keys[0]) return "changed who signs or pays";
  if (a.blockhash !== b.blockhash) return "changed the transaction's blockhash";
  const before = new Map(accountsOf(a, tables).map((x) => [x.id, x.writable]));
  for (const x of accountsOf(b, tables)) {
    const was = before.get(x.id);
    if (was === undefined ? x.writable : was !== x.writable) return "changed which accounts the transaction writes to";
  }
  const all = instructionsOf(b, tables);
  if (all.some((ix) => ix.program === LIGHTHOUSE && !isAssertion(ix.data))) return "added Lighthouse instructions that are not checks";
  for (const ix of all.filter((ix) => ix.program === COMPUTE_BUDGET)) {
    const tag = ix.data[0];
    const known = tag === 1 || tag === 4 ? u32(ix.data) !== null : tag === 2 ? (u32(ix.data) ?? Infinity) <= MAX_COMPUTE_UNITS : tag === 3 && u64(ix.data) !== null;
    if (ix.accounts > 0 || !known) return "changed the transaction (compute budget instructions)";
  }
  const was = instructionsOf(a, tables);
  if (unitPrice(all) > unitPrice(was)) return "raised the transaction's priority fee";
  const wasKept = was.filter((ix) => ix.program !== COMPUTE_BUDGET);
  const kept = all.filter((ix) => ix.program !== LIGHTHOUSE && ix.program !== COMPUTE_BUDGET);
  if (kept.length === wasKept.length && kept.every((ix, i) => ix.key === wasKept[i].key)) return null;
  const wasKeys = new Set(wasKept.map((ix) => ix.key));
  const odd = [...kept.filter((ix) => !wasKeys.has(ix.key)), ...wasKept.filter((ix) => !kept.some((k) => k.key === ix.key))];
  const names = [...new Set(odd.map((ix) => PROGRAM_NAMES[ix.program] ?? `${ix.program.slice(0, 4)}…${ix.program.slice(-4)}`))];
  return names.length ? `changed the transaction (${names.join(", ")} instructions)` : "changed the order of the transaction's instructions";
}
