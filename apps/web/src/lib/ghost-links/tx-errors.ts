import type { PrimaryActionState } from "@/components/ghost-links/primary-action-button";

/**
 * Normalizes wallet / RPC / program errors into a distinct, user-meaningful
 * category — never a single generic message. Feeds both the
 * PrimaryActionButton state machine and the inline error copy.
 */
export type NormalizedTxError = {
  /** Terminal action-button state to show. */
  action: Extract<
    PrimaryActionState,
    "failed" | "signature-rejected" | "rpc-unavailable" | "blockhash-expired"
  >;
  /** Human-readable, specific explanation. */
  message: string;
};

export function normalizeTxError(error: unknown): NormalizedTxError {
  const raw =
    error instanceof Error
      ? `${error.name}: ${error.message}`
      : typeof error === "string"
        ? error
        : JSON.stringify(error ?? "");
  const s = raw.toLowerCase();

  if (/reject|denied|declined|user rejected|cancell?ed|not approve/.test(s)) {
    return {
      action: "signature-rejected",
      message:
        "You declined the signature in your wallet. No funds moved — approve the request to continue.",
    };
  }
  if (/wrong cluster|program that does not exist|programaccountnotfound|attempt to load a program/.test(s)) {
    return {
      action: "failed",
      message:
        "This transaction was sent to the wrong Solana cluster, so the Looter program was not found there. " +
        "Check that your wallet is set to Devnet, then try again — no funds moved.",
    };
  }
  if (/blockhash|block height exceeded|transaction expired|expired/.test(s)) {
    return {
      action: "blockhash-expired",
      message:
        "The transaction expired before it confirmed. This is safe — nothing was submitted; please retry.",
    };
  }
  if (/insufficient|0x1\b|debit an account but found no record|not enough/.test(s)) {
    return {
      action: "failed",
      message:
        "Insufficient balance to cover the amount plus fees and rent. Reduce the amount and try again.",
    };
  }
  if (/simulat/.test(s)) {
    return {
      action: "failed",
      message:
        "The transaction failed simulation on-chain. No funds left your wallet — you can safely try again.",
    };
  }
  if (/failed to fetch|network request failed|fetch|econnrefused|timeout|503|502|rpc|websocket/.test(s)) {
    return {
      action: "rpc-unavailable",
      message:
        "The Solana RPC endpoint did not respond. Your funds are untouched — retry in a moment.",
    };
  }
  if (/account was not created|funds were not moved/.test(s)) {
    return {
      action: "failed",
      message:
        "The wallet returned a signature but the on-chain account was not created. Do not treat this as success — retry.",
    };
  }
  return {
    action: "failed",
    message:
      error instanceof Error && error.message
        ? error.message
        : "The transaction could not be confirmed. No funds left your wallet — you can try again.",
  };
}

/** Static rent estimates (lamports) matching the program's account sizes. */
export const RENT_CLAIM_ACCOUNT_LAMPORTS = 1_906_560n; // 146-byte GhostClaim
export const RENT_ESCROW_ATA_LAMPORTS = 2_039_280n; // 165-byte SPL token account
export const NETWORK_FEE_LAMPORTS = 5_000n; // ~1 signature
