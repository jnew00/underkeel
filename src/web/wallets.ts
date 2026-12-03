// Solana wallets through the Wallet Standard (github.com/wallet-standard/wallet-standard),
// without its library: the app announces itself with a "wallet-standard:app-ready" event and
// wallets register through the API it carries; wallets that load later send
// "wallet-standard:register-wallet" with a callback that takes the same API.
import { useSyncExternalStore } from "react";

export interface StandardWallet {
  readonly name: string;
  readonly icon: string;
  readonly chains: readonly string[];
  readonly features: Readonly<Record<string, unknown>>;
}
interface ConnectFeature {
  connect(): Promise<{ accounts: readonly { address: string; chains: readonly string[] }[] }>;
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

/** Asks the wallet for its accounts (no signature) and returns the first Solana address. */
export async function connectAddress(w: StandardWallet): Promise<string | null> {
  const { accounts } = await (w.features["standard:connect"] as ConnectFeature).connect();
  return accounts.find((a) => a.chains?.some((c) => c.startsWith("solana:")))?.address ?? null;
}
