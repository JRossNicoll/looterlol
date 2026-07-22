use anchor_lang::prelude::*;

/// Domain-separation prefix for the claim commitment.
/// MUST match packages/shared/src/constants.ts (`COMMITMENT_DOMAIN`).
/// Pinned by packages/shared/test-vectors/commitments.json.
pub const COMMITMENT_DOMAIN: &[u8] = b"ghost-links-v1";

/// PDA seed prefixes. MUST match the SDK.
pub const CLAIM_SEED: &[u8] = b"ghost-link";
pub const CONFIG_SEED: &[u8] = b"config";

/// Hard protocol cap on the fee an admin can configure (5%).
pub const MAX_PROTOCOL_FEE_BPS: u16 = 500;
pub const BPS_DENOMINATOR: u64 = 10_000;

/// `expires_at` sentinel meaning "never expires" (refund is then impossible).
pub const NO_EXPIRY: i64 = 0;

/// Reject expirations further out than ~10 years: guards nonsense timestamps.
pub const MAX_EXPIRY_HORIZON_SECONDS: i64 = 10 * 365 * 24 * 60 * 60;

/// Maximum number of SPL mints the on-chain allowlist can hold.
pub const MAX_SUPPORTED_MINTS: usize = 16;

/// `asset_mint` sentinel for native SOL: the System Program id.
/// Documented in docs/ARCHITECTURE.md; mirrored as NATIVE_SOL_SENTINEL in TS.
pub fn native_sol_sentinel() -> Pubkey {
    anchor_lang::system_program::ID
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum ClaimStatus {
    Created,
    Claimed,
    Refunded,
    /// Reserved for a future revocable-link mode. Never set in v1: a funded
    /// link cannot be cancelled before expiry (bearer guarantee).
    Cancelled,
}

/// One escrowed claim. PDA seeds: ["ghost-link", commitment].
///
/// The account is intentionally NEVER closed: keeping it alive is what makes
/// commitment reuse and re-initialization structurally impossible, and it
/// preserves an on-chain audit record. The rent (~0.002 SOL) is the price of
/// that guarantee and is disclosed in the UI fee breakdown.
#[account]
#[derive(InitSpace)]
pub struct GhostClaim {
    /// Layout version for forward migrations.
    pub version: u8,
    /// Wallet that funded the claim; sole authority for refunds.
    pub creator: Pubkey,
    /// SPL mint, or the System Program id for native SOL.
    pub asset_mint: Pubkey,
    /// SHA-256("ghost-links-v1" || secret). The raw secret never appears
    /// on-chain until the moment of a claim.
    pub commitment: [u8; 32],
    /// Escrowed amount in lamports / raw token units. The recipient receives
    /// exactly this amount; the protocol fee was charged on top at creation.
    pub amount: u64,
    /// Protocol fee paid at creation (recorded for indexing/audit).
    pub protocol_fee: u64,
    pub created_at: i64,
    /// Unix seconds, or NO_EXPIRY (0) for links that never expire.
    pub expires_at: i64,
    pub claimed_at: i64,
    pub refunded_at: i64,
    pub status: ClaimStatus,
    pub bump: u8,
}

impl GhostClaim {
    pub const SPACE: usize = 8 + Self::INIT_SPACE;

    pub fn is_expired(&self, now: i64) -> bool {
        self.expires_at != NO_EXPIRY && now > self.expires_at
    }
}

/// Singleton protocol configuration. PDA seeds: ["config"].
#[account]
#[derive(InitSpace)]
pub struct ProtocolConfig {
    /// Admin authority. A multisig in production (docs/DEPLOYMENT.md).
    /// Can pause NEW deposits and tune fees/allowlist. It has NO path to
    /// escrowed funds and cannot block claims or refunds.
    pub admin: Pubkey,
    /// Account that receives protocol fees.
    pub fee_recipient: Pubkey,
    pub protocol_fee_bps: u16,
    pub min_sol_lamports: u64,
    pub max_sol_lamports: u64,
    /// Blocks create_* instructions only. claim_* / refund_* always work.
    pub paused: bool,
    #[max_len(MAX_SUPPORTED_MINTS)]
    pub supported_mints: Vec<Pubkey>,
    pub bump: u8,
}

impl ProtocolConfig {
    pub const SPACE: usize = 8 + Self::INIT_SPACE;

    pub fn is_mint_supported(&self, mint: &Pubkey) -> bool {
        self.supported_mints.contains(mint)
    }
}

/// commitment = SHA-256(domain || secret), computed on-chain so the program
/// never trusts a client-side claim of validity.
pub fn compute_commitment(secret: &[u8; 32]) -> [u8; 32] {
    anchor_lang::solana_program::hash::hashv(&[COMMITMENT_DOMAIN, secret]).to_bytes()
}

/// Checked bps fee: floor(amount * bps / 10_000) via u128, mirroring the
/// TypeScript implementation exactly.
pub fn compute_protocol_fee(amount: u64, bps: u16) -> Option<u64> {
    let wide = (amount as u128).checked_mul(bps as u128)?;
    let fee = wide.checked_div(BPS_DENOMINATOR as u128)?;
    u64::try_from(fee).ok()
}
