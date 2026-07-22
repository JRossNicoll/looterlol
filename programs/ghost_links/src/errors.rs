use anchor_lang::prelude::*;

#[error_code]
pub enum GhostLinksError {
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Amount is below the configured minimum")]
    AmountBelowMinimum,
    #[msg("Amount exceeds the configured maximum")]
    AmountAboveMaximum,
    #[msg("Expiration must be in the future (or 0 for no expiry)")]
    InvalidExpiration,
    #[msg("Expiration is unreasonably far in the future")]
    ExpirationTooFar,
    #[msg("Commitment must not be all zeroes")]
    InvalidCommitment,
    #[msg("Secret does not match the claim commitment")]
    CommitmentMismatch,
    #[msg("Claim is not in an active state")]
    ClaimNotActive,
    #[msg("Claim has expired and can only be refunded by its creator")]
    ClaimExpired,
    #[msg("Claim has not expired yet; refunds are only possible after expiry")]
    ClaimNotExpired,
    #[msg("Claims without an expiration can never be refunded")]
    RefundImpossibleNoExpiry,
    #[msg("Token mint is not on the supported allowlist")]
    UnsupportedMint,
    #[msg("New deposits are paused; existing claims and refunds still work")]
    ProtocolPaused,
    #[msg("Arithmetic overflow")]
    MathOverflow,
    #[msg("Protocol fee exceeds the hard cap")]
    FeeTooHigh,
    #[msg("Only the protocol admin may perform this action")]
    Unauthorized,
    #[msg("Supported mint list is full")]
    MintListFull,
    #[msg("Recipient account is invalid for this claim")]
    InvalidRecipient,
    #[msg("Escrow does not hold the expected balance")]
    EscrowBalanceMismatch,
    #[msg("Minimum amount cannot exceed maximum amount")]
    InvalidAmountBounds,
    #[msg("Fee recipient does not match protocol config")]
    InvalidFeeRecipient,
}
