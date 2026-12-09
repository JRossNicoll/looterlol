import { PublicKey } from "@solana/web3.js";

export const NATIVE_MODE = process.env.NEXT_PUBLIC_LOOTER_NATIVE_MODE === "true";
export const MAINNET_RPC = process.env.NEXT_PUBLIC_LOOTER_NATIVE_RPC_URL || "https://api.mainnet-beta.solana.com";
export const MAINNET_GENESIS = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2d";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export type NativeAsset = "SOL" | "USDC";

export function parseNativeAmount(value: string, asset: NativeAsset): bigint {
  const decimals = asset === "SOL" ? 9 : 6;
  if (value.length > 32 || !/^\d+(\.\d+)?$/.test(value)) throw new Error("Enter a positive decimal amount.");
  const [whole = "", fraction = ""] = value.split(".");
  if (fraction.length > decimals) throw new Error("Too many decimal places.");
  const raw = BigInt(whole) * 10n ** BigInt(decimals) + BigInt(fraction.padEnd(decimals, "0"));
  if (raw <= 0n || raw > 18446744073709551615n) throw new Error("Amount is outside the supported range.");
  return raw;
}

export function parseNativeRecipient(value: string): PublicKey {
  const key = new PublicKey(value.trim());
  if (!PublicKey.isOnCurve(key.toBytes())) throw new Error("Enter a standard Solana wallet address.");
  return key;
}

export function paymentRequestUrl(origin: string, recipient: string, amount: string, asset: NativeAsset): string {
  const key = parseNativeRecipient(recipient);
  parseNativeAmount(amount, asset);
  const url = new URL("/native", origin);
  url.searchParams.set("recipient", key.toBase58());
  url.searchParams.set("amount", amount);
  url.searchParams.set("asset", asset);
  return url.toString();
}
