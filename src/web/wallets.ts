// Solana wallets through the Wallet Standard (github.com/wallet-standard/wallet-standard),
// without its library: the app announces itself with a "wallet-standard:app-ready" event and
// wallets register through the API it carries; wallets that load later send
// "wallet-standard:register-wallet" with a callback that takes the same API.
import { useSyncExternalStore } from "react";

export interface WalletAccount {
  readonly address: string;
  readonly publicKey: Uint8Array;
  readonly chains: readonly string[];
  readonly features: readonly string[];
}
export interface StandardWallet {
  readonly name: string;
  readonly icon: string;
  readonly chains: readonly string[];
  readonly features: Readonly<Record<string, unknown>>;
  readonly accounts: readonly WalletAccount[];
}
interface ConnectFeature {
  connect(): Promise<{ accounts: readonly WalletAccount[] }>;
}
interface EventsFeature {
  on(event: "change", listener: (props: { accounts?: readonly WalletAccount[]; features?: unknown; chains?: unknown }) => void): () => void;
}
interface SignTransactionFeature {
  supportedTransactionVersions: readonly ("legacy" | 0)[];
  signTransaction(...inputs: { account: WalletAccount; transaction: Uint8Array; chain: string }[]): Promise<readonly { signedTransaction: Uint8Array }[]>;
}

let wallets: readonly StandardWallet[] = [];
const listeners = new Set<() => void>();
const isSolana = (w: StandardWallet) => w.chains.some((c) => c.startsWith("solana:")) && "standard:connect" in w.features;

const api = Object.freeze({
  register(...added: StandardWallet[]) {
    wallets = [...wallets, ...added.filter((w) => isSolana(w) && !wallets.includes(w))];
    listeners.forEach((l) => l());
    return () => {
      wallets = wallets.filter((w) => !added.includes(w));
      listeners.forEach((l) => l());
    };
  },
});

addEventListener("wallet-standard:register-wallet", (e) => (e as CustomEvent<(a: typeof api) => void>).detail(api));
dispatchEvent(new CustomEvent("wallet-standard:app-ready", { detail: api }));

export function useSolanaWallets() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => wallets,
  );
}

/**
 * The wallet the visitor connected, with the account object it gave (signing needs that object,
 * not only its address). Gone on reload: the page asks to connect again rather than reconnecting
 * on its own.
 */
export type Connected = { wallet: StandardWallet; account: WalletAccount } | null;
let connected: Connected = null;
/** Goes up on every connect and every wallet event: a sale under review or being signed belongs to one generation. */
let generation = 0;
let stopEvents: (() => void) | null = null;
const connectedListeners = new Set<() => void>();
const setConnected = (c: Connected) => {
  connected = c;
  generation++;
  connectedListeners.forEach((l) => l());
};
export const getConnected = () => connected;
export const getGeneration = () => generation;
export function onConnectedChange(l: () => void): () => void {
  connectedListeners.add(l);
  return () => void connectedListeners.delete(l);
}
export function useConnected(): Connected {
  return useSyncExternalStore(onConnectedChange, () => connected);
}

const MAINNET = "solana:mainnet";

/** Asks the wallet for its accounts (no signature), keeps the connection, and returns the first Solana address. */
export async function connectAddress(w: StandardWallet): Promise<string | null> {
  const { accounts } = await (w.features["standard:connect"] as ConnectFeature).connect();
  const account = accounts.find((a) => a.chains?.includes(MAINNET)) ?? accounts.find((a) => a.chains?.some((c) => c.startsWith("solana:")));
  stopEvents?.();
  stopEvents = null;
  setConnected(account ? { wallet: w, account } : null);
  const events = w.features["standard:events"] as EventsFeature | undefined;
  if (account && events) {
    // A change of accounts, chains or features: keep the wallet's new object for the same
    // address, or drop the connection when the address has gone. Either way the object changes,
    // which closes any sale under review.
    stopEvents = events.on("change", () => {
      const same = w.accounts.find((a) => a.address === account.address);
      setConnected(same ? { wallet: w, account: same } : null);
    });
  }
  return account?.address ?? null;
}

/** Whether the connection can sign a transaction of this version for `address` on mainnet. */
export function canSign(c: Connected, address: string, version: "legacy" | 0 = 0): boolean {
  if (!c || c.account.address !== address) return false;
  const feature = c.wallet.features["solana:signTransaction"] as SignTransactionFeature | undefined;
  return (
    c.account.chains.includes(MAINNET) &&
    c.account.features.includes("solana:signTransaction") &&
    !!feature?.supportedTransactionVersions?.includes(version)
  );
}

/** Asks the wallet to sign (not send) the transaction; returns the signed bytes. Throws when the visitor declines. */
export async function signTransaction(c: NonNullable<Connected>, transaction: Uint8Array): Promise<Uint8Array> {
  const feature = c.wallet.features["solana:signTransaction"] as SignTransactionFeature;
  const [out] = await feature.signTransaction({ account: c.account, transaction, chain: MAINNET });
  if (!out?.signedTransaction) throw new Error("The wallet returned no signed transaction.");
  return out.signedTransaction;
}
