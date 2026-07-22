import type { Network as DisplayNetwork } from "./types";

/**
 * Client-safe app configuration derived from NEXT_PUBLIC_ env vars. Bridges
 * the real protocol network id (`mainnet-beta`) to the v0 display `Network`
 * union (`mainnet`) used by the ported visual components.
 */
export type ProtocolNetwork = "localnet" | "devnet" | "mainnet-beta";

export function protocolNetwork(): ProtocolNetwork {
  const n = process.env.NEXT_PUBLIC_SOLANA_NETWORK;
  if (n === "devnet" || n === "mainnet-beta" || n === "localnet") return n;
  return "localnet";
}

export function displayNetwork(): DisplayNetwork {
  const n = protocolNetwork();
  return n === "mainnet-beta" ? "mainnet" : n;
}

export function programAddress(): string {
  return (
    process.env.NEXT_PUBLIC_GHOST_LINKS_PROGRAM_ID ??
    "3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy"
  );
}

export function explorerBase(): string {
  return process.env.NEXT_PUBLIC_EXPLORER_URL ?? "https://explorer.solana.com";
}

/** Explorer URL for a transaction signature, cluster-aware. */
export function explorerTxHref(signature: string): string {
  const n = protocolNetwork();
  const cluster =
    n === "mainnet-beta"
      ? ""
      : n === "devnet"
        ? "?cluster=devnet"
        : "?cluster=custom&customUrl=http%3A%2F%2F127.0.0.1%3A8899";
  return `${explorerBase()}/tx/${signature}${cluster}`;
}
