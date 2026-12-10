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
