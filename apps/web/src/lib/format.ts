import { rawToUi } from "@ghost-links/shared";

export function formatAmount(raw: string | bigint, decimals: number, symbol: string): string {
  return `${rawToUi(typeof raw === "bigint" ? raw : BigInt(raw), decimals)} ${symbol}`;
}

export function shortAddress(address: string, chars = 4): string {
  return address.length <= chars * 2 + 3
    ? address
    : `${address.slice(0, chars)}…${address.slice(-chars)}`;
}

export function formatUnix(ts: number): string {
  if (!ts) return "—";
  return new Date(ts * 1000).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function relativeExpiry(expiresAt: number): string {
  if (!expiresAt) return "Never expires";
  const delta = expiresAt * 1000 - Date.now();
  if (delta <= 0) return "Expired";
  const hours = Math.floor(delta / 3_600_000);
  if (hours < 1) return `Expires in ${Math.max(1, Math.floor(delta / 60_000))} min`;
  if (hours < 48) return `Expires in ${hours} h`;
  return `Expires in ${Math.floor(hours / 24)} d`;
}

export function explorerTx(explorerUrl: string, network: string, signature: string): string {
  const cluster =
    network === "mainnet-beta"
      ? ""
      : network === "devnet"
        ? "?cluster=devnet"
        : "?cluster=custom&customUrl=http%3A%2F%2F127.0.0.1%3A8899";
  return `${explorerUrl}/tx/${signature}${cluster}`;
}
