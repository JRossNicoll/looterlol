/**
 * Anchor discriminators, precomputed as sha256("global:<ix>")[0..8] and
 * sha256("account:<Account>")[0..8]. Pinned by test/discriminators.test.ts,
 * which recomputes them from scratch — a mismatch there means the program
 * interface changed and the SDK must be regenerated.
 */
export const IX = {
  initializeConfig: Uint8Array.from([208, 127, 21, 1, 194, 190, 196, 70]),
  updateConfig: Uint8Array.from([29, 158, 252, 191, 10, 83, 219, 99]),
  setSupportedMint: Uint8Array.from([242, 25, 18, 235, 134, 193, 139, 7]),
  createSolClaim: Uint8Array.from([24, 77, 19, 180, 92, 23, 62, 225]),
  createSplClaim: Uint8Array.from([241, 214, 248, 48, 2, 217, 153, 20]),
  claimSol: Uint8Array.from([139, 113, 179, 189, 190, 30, 132, 195]),
  claimSpl: Uint8Array.from([178, 141, 219, 41, 138, 211, 162, 60]),
  refundSol: Uint8Array.from([158, 68, 131, 114, 106, 77, 56, 13]),
  refundSpl: Uint8Array.from([121, 79, 57, 29, 6, 199, 238, 125]),
} as const;

export const ACCOUNT = {
  ghostClaim: Uint8Array.from([108, 75, 102, 133, 207, 211, 4, 224]),
  protocolConfig: Uint8Array.from([207, 91, 250, 28, 152, 179, 215, 209]),
} as const;

/** Anchor's mapping of instruction/account names for discriminator hashing. */
export const IX_NAMES: Record<keyof typeof IX, string> = {
  initializeConfig: "initialize_config",
  updateConfig: "update_config",
  setSupportedMint: "set_supported_mint",
  createSolClaim: "create_sol_claim",
  createSplClaim: "create_spl_claim",
  claimSol: "claim_sol",
  claimSpl: "claim_spl",
  refundSol: "refund_sol",
  refundSpl: "refund_spl",
};

export const ACCOUNT_NAMES: Record<keyof typeof ACCOUNT, string> = {
  ghostClaim: "GhostClaim",
  protocolConfig: "ProtocolConfig",
};
