import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import type { TokenInfo } from "@ghost-links/shared";
import { NATIVE_SOL_SENTINEL } from "@ghost-links/shared";
import { env } from "./env";

/**
 * Token configuration is environment-driven — no mainnet mints in code.
 * SUPPORTED_SPL_TOKENS format: "mint:symbol:decimals,mint:symbol:decimals".
 */
export function supportedTokens(): TokenInfo[] {
  const e = env();
  const network = e.NEXT_PUBLIC_SOLANA_NETWORK;
  const sol: TokenInfo = {
    network,
    mint: NATIVE_SOL_SENTINEL,
    symbol: "SOL",
    name: "Solana",
    decimals: 9,
    logoUri: null,
    enabled: true,
    tokenProgram: NATIVE_SOL_SENTINEL,
  };
  const spl = e.SUPPORTED_SPL_TOKENS.split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .flatMap((entry): TokenInfo[] => {
      const [mint, symbol, decimals] = entry.split(":");
      if (!mint || !symbol || decimals === undefined) return [];
      const parsed = Number(decimals);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 18) return [];
      return [
        {
          network,
          mint,
          symbol,
          name: symbol,
          decimals: parsed,
          logoUri: null,
          enabled: true,
          tokenProgram: TOKEN_PROGRAM_ID.toBase58(),
        },
      ];
    });
  return [sol, ...spl];
}

export function findToken(mint: string): TokenInfo | undefined {
  return supportedTokens().find((t) => t.mint === mint);
}
