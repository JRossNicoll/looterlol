use anchor_lang::prelude::*;

#[event]
pub struct ClaimCreated {
    pub claim: Pubkey,
    pub bearer_pubkey: Pubkey,
    pub nonce: u64,
    pub creator: Pubkey,
    pub asset_mint: Pubkey,
    pub amount: u64,
    pub protocol_fee: u64,
    pub created_at: i64,
    pub expires_at: i64,
}

#[event]
pub struct ClaimClaimed {
    pub claim: Pubkey,
    pub recipient: Pubkey,
    pub creator: Pubkey,
    pub asset_mint: Pubkey,
    pub amount: u64,
    pub claimed_at: i64,
}

#[event]
pub struct ClaimRefunded {
    pub claim: Pubkey,
    pub creator: Pubkey,
    pub asset_mint: Pubkey,
    pub amount: u64,
    pub refunded_at: i64,
}

#[event]
pub struct ConfigUpdated {
    pub admin: Pubkey,
    pub fee_recipient: Pubkey,
    pub protocol_fee_bps: u16,
    pub max_claim_lifetime_seconds: i64,
    pub paused: bool,
}
