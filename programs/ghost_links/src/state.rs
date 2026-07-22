use anchor_lang::prelude::*;

/// Domain-separation prefix for the claim authorization message.
/// MUST match packages/shared/src/constants.ts (`CLAIM_AUTH_DOMAIN`).
/// Pinned by packages/shared/test-vectors/bearer-claims.json.
pub const CLAIM_AUTH_DOMAIN: &[u8] = b"ghost-links-claim-v1";

/// PDA seed prefixes. MUST match the SDK.
/// Claim PDA = ["ghost-link", bearer_pubkey].
pub const CLAIM_SEED: &[u8] = b"ghost-link";
pub const CONFIG_SEED: &[u8] = b"config";

/// Hard protocol cap on the fee an admin can configure (5%).
pub const MAX_PROTOCOL_FEE_BPS: u16 = 500;
pub const BPS_DENOMINATOR: u64 = 10_000;

/// Hard on-chain ceiling for the configurable claim lifetime (366 days).
/// The configured default is 30 days (set at initialization); every claim
/// MUST expire, so every unclaimed transfer eventually becomes refundable.
pub const ABSOLUTE_MAX_CLAIM_LIFETIME_SECONDS: i64 = 366 * 24 * 60 * 60;

/// Maximum number of SPL mints the on-chain allowlist can hold.
pub const MAX_SUPPORTED_MINTS: usize = 16;

/// Byte length of the canonical claim authorization message:
/// domain(20) + genesis(32) + program(32) + claim(32) + recipient(32)
/// + nonce u64 LE(8) + expires_at i64 LE(8).
pub const CLAIM_MESSAGE_LEN: usize = 20 + 32 + 32 + 32 + 32 + 8 + 8;

/// `asset_mint` sentinel for native SOL: the System Program id.
pub fn native_sol_sentinel() -> Pubkey {
    anchor_lang::system_program::ID
}

/// One escrowed claim. PDA seeds: ["ghost-link", bearer_pubkey].
///
/// The account is CLOSED on settlement (claim or refund) with its rent
/// returned to the creator — no permanent state growth. Replay after closure
/// is impossible because authorization is a signature over this claim's
/// unique (pda, nonce, expires_at, recipient) tuple: re-creating a claim at
/// the same PDA requires new funds and issues a new nonce, which old
/// signatures do not cover.
#[account]
#[derive(InitSpace)]
pub struct GhostClaim {
    /// Layout version for forward migrations.
    pub version: u8,
    /// Wallet that funded the claim; receives refunds and all closed rent.
    pub creator: Pubkey,
    /// SPL mint, or the System Program id for native SOL.
    pub asset_mint: Pubkey,
    /// Ed25519 public key of the bearer keypair. The private key exists only
    /// inside the claim URL fragment; it never touches chain or backend.
    pub bearer_pubkey: Pubkey,
    /// Random per-claim value bound into the authorization message; makes
    /// every claim authorization unique even if a bearer key were reused.
    pub nonce: u64,
    /// Escrowed amount. The recipient receives exactly this amount.
    pub amount: u64,
    /// Protocol fee paid at creation (recorded for indexing/audit).
    pub protocol_fee: u64,
    pub created_at: i64,
    /// Unix seconds. Always > created_at; claims MUST expire.
    pub expires_at: i64,
    pub bump: u8,
}

impl GhostClaim {
    pub const SPACE: usize = 8 + Self::INIT_SPACE;

    pub fn is_expired(&self, now: i64) -> bool {
        now > self.expires_at
    }
}

/// Singleton protocol configuration. PDA seeds: ["config"].
#[account]
#[derive(InitSpace)]
pub struct ProtocolConfig {
    /// Admin authority. A multisig in production (docs/DEPLOYMENT.md).
    /// No path to escrowed funds; cannot block claims or refunds.
    pub admin: Pubkey,
    pub fee_recipient: Pubkey,
    pub protocol_fee_bps: u16,
    pub min_sol_lamports: u64,
    pub max_sol_lamports: u64,
    /// Maximum allowed (expires_at - now) at creation. Default 30 days,
    /// hard-capped at ABSOLUTE_MAX_CLAIM_LIFETIME_SECONDS.
    pub max_claim_lifetime_seconds: i64,
    /// Genesis hash of the cluster this deployment serves, set once at
    /// initialization. Bound into every claim authorization message so a
    /// signature from one cluster can never authorize a claim on another.
    pub genesis_hash: [u8; 32],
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

/// Canonical claim authorization message. Byte-identical to the TypeScript
/// implementation in packages/sdk/src/message.ts; pinned by the shared
/// bearer-claims test vectors.
pub fn build_claim_message(
    genesis_hash: &[u8; 32],
    program_id: &Pubkey,
    claim: &Pubkey,
    recipient: &Pubkey,
    nonce: u64,
    expires_at: i64,
) -> [u8; CLAIM_MESSAGE_LEN] {
    let mut out = [0u8; CLAIM_MESSAGE_LEN];
    let mut off = 0;
    for part in [
        CLAIM_AUTH_DOMAIN,
        genesis_hash.as_ref(),
        program_id.as_ref(),
        claim.as_ref(),
        recipient.as_ref(),
        &nonce.to_le_bytes(),
        &expires_at.to_le_bytes(),
    ] {
        out[off..off + part.len()].copy_from_slice(part);
        off += part.len();
    }
    debug_assert_eq!(off, CLAIM_MESSAGE_LEN);
    out
}

/// Checked bps fee: floor(amount * bps / 10_000) via u128, mirroring the
/// TypeScript implementation exactly.
pub fn compute_protocol_fee(amount: u64, bps: u16) -> Option<u64> {
    let wide = (amount as u128).checked_mul(bps as u128)?;
    let fee = wide.checked_div(BPS_DENOMINATOR as u128)?;
    u64::try_from(fee).ok()
}
