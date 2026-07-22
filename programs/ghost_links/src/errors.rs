use anchor_lang::prelude::*;

#[error_code]
pub enum GhostLinksError {
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Amount is below the configured minimum")]
    AmountBelowMinimum,
    #[msg("Amount exceeds the configured maximum")]
    AmountAboveMaximum,
    #[msg("Expiration must be in the future")]
    InvalidExpiration,
    #[msg("Expiration exceeds the configured maximum claim lifetime")]
    ExpiryTooLong,
    #[msg("Claim lifetime configuration is out of bounds")]
    InvalidLifetimeConfig,
    #[msg("Bearer public key is invalid")]
    InvalidBearerKey,
    #[msg("Claim nonce must be non-zero")]
    InvalidNonce,
    #[msg("Claim has expired and can only be refunded by its creator")]
    ClaimExpired,
    #[msg("Claim has not expired yet; refunds are only possible after expiry")]
    ClaimNotExpired,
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
    #[msg("Transaction is missing the Ed25519 signature verification instruction")]
    MissingSignatureVerification,
    #[msg("Ed25519 verification instruction is malformed")]
    MalformedSignatureVerification,
    #[msg("Ed25519 verification used a key other than this claim's bearer key")]
    BearerKeyMismatch,
    #[msg("Signed authorization message does not match this claim and recipient")]
    AuthorizationMessageMismatch,
}
