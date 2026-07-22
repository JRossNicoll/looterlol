//! ghost_links — non-custodial bearer-claim escrow for SOL and SPL tokens.
//!
//! A creator deposits funds into a PDA derived from a per-claim Ed25519
//! bearer PUBLIC key. The matching private key travels only inside the claim
//! URL fragment. Claiming requires an Ed25519 signature — checked by the
//! native ed25519 program and bound by this program via the instructions
//! sysvar — over a canonical message that pins the cluster genesis hash,
//! program id, claim PDA, recipient, per-claim nonce and expiry. The secret
//! key itself is never revealed on-chain, so claims cannot be front-run or
//! redirected by whoever sees the transaction.
//!
//! Claims MUST expire (configurable maximum lifetime, default 30 days), so
//! every unclaimed transfer eventually becomes refundable by its creator.
//! Claim accounts are fully closed on settlement; rent returns to the
//! creator and no permanent per-claim state accumulates.

use anchor_lang::prelude::*;
use anchor_lang::solana_program::sysvar::instructions::{
    load_current_index_checked, load_instruction_at_checked, ID as INSTRUCTIONS_SYSVAR_ID,
};
use anchor_lang::system_program::{self, Transfer};
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, CloseAccount, Mint, Token, TokenAccount, TransferChecked};

pub mod ed25519;
pub mod errors;
pub mod events;
pub mod state;

use ed25519::verify_ed25519_ix;
use errors::GhostLinksError;
use events::*;
use state::*;

declare_id!("3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy");

/// Loads and verifies the Ed25519 signature-verification instruction that
/// must directly precede the currently executing claim instruction.
fn require_claim_authorization(
    instructions_sysvar: &AccountInfo,
    config: &ProtocolConfig,
    claim: &GhostClaim,
    claim_key: &Pubkey,
    recipient: &Pubkey,
) -> Result<()> {
    // load_* are the CHECKED sysvar APIs: they validate the account address
    // is the real instructions sysvar, so a substituted account fails here.
    let current_index = load_current_index_checked(instructions_sysvar)?;
    require!(
        current_index > 0,
        GhostLinksError::MissingSignatureVerification
    );
    let ed_index = current_index - 1;
    let ed_ix = load_instruction_at_checked(ed_index as usize, instructions_sysvar)?;
    let expected = build_claim_message(
        &config.genesis_hash,
        &crate::ID,
        claim_key,
        recipient,
        claim.nonce,
        claim.expires_at,
    );
    verify_ed25519_ix(&ed_ix, ed_index, &claim.bearer_pubkey, &expected)
}

#[program]
pub mod ghost_links {
    use super::*;

    pub fn initialize_config(
        ctx: Context<InitializeConfig>,
        protocol_fee_bps: u16,
        min_sol_lamports: u64,
        max_sol_lamports: u64,
        max_claim_lifetime_seconds: i64,
        genesis_hash: [u8; 32],
    ) -> Result<()> {
        require!(
            protocol_fee_bps <= MAX_PROTOCOL_FEE_BPS,
            GhostLinksError::FeeTooHigh
        );
        require!(min_sol_lamports > 0, GhostLinksError::ZeroAmount);
        require!(
            min_sol_lamports <= max_sol_lamports,
            GhostLinksError::InvalidAmountBounds
        );
        require!(
            max_claim_lifetime_seconds > 0
                && max_claim_lifetime_seconds <= ABSOLUTE_MAX_CLAIM_LIFETIME_SECONDS,
            GhostLinksError::InvalidLifetimeConfig
        );

        let config = &mut ctx.accounts.config;
        config.admin = ctx.accounts.admin.key();
        config.fee_recipient = ctx.accounts.fee_recipient.key();
        config.protocol_fee_bps = protocol_fee_bps;
        config.min_sol_lamports = min_sol_lamports;
        config.max_sol_lamports = max_sol_lamports;
        config.max_claim_lifetime_seconds = max_claim_lifetime_seconds;
        // The cluster identity is pinned once at initialization and is
        // immutable afterwards: it anchors cross-network replay protection.
        config.genesis_hash = genesis_hash;
        config.paused = false;
        config.supported_mints = Vec::new();
        config.bump = ctx.bumps.config;

        emit!(ConfigUpdated {
            admin: config.admin,
            fee_recipient: config.fee_recipient,
            protocol_fee_bps: config.protocol_fee_bps,
            max_claim_lifetime_seconds: config.max_claim_lifetime_seconds,
            paused: config.paused,
        });
        Ok(())
    }

    pub fn update_config(ctx: Context<AdminOnly>, params: UpdateConfigParams) -> Result<()> {
        let config = &mut ctx.accounts.config;
        if let Some(bps) = params.protocol_fee_bps {
            require!(bps <= MAX_PROTOCOL_FEE_BPS, GhostLinksError::FeeTooHigh);
            config.protocol_fee_bps = bps;
        }
        if let Some(recipient) = params.fee_recipient {
            config.fee_recipient = recipient;
        }
        if let Some(min) = params.min_sol_lamports {
            require!(min > 0, GhostLinksError::ZeroAmount);
            config.min_sol_lamports = min;
        }
        if let Some(max) = params.max_sol_lamports {
            config.max_sol_lamports = max;
        }
        require!(
            config.min_sol_lamports <= config.max_sol_lamports,
            GhostLinksError::InvalidAmountBounds
        );
        if let Some(lifetime) = params.max_claim_lifetime_seconds {
            require!(
                lifetime > 0 && lifetime <= ABSOLUTE_MAX_CLAIM_LIFETIME_SECONDS,
                GhostLinksError::InvalidLifetimeConfig
            );
            config.max_claim_lifetime_seconds = lifetime;
        }
        // Pause blocks NEW deposits only; claim/refund paths never read it.
        // genesis_hash is intentionally NOT updatable.
        if let Some(paused) = params.paused {
            config.paused = paused;
        }
        if let Some(admin) = params.new_admin {
            config.admin = admin;
        }

        emit!(ConfigUpdated {
            admin: config.admin,
            fee_recipient: config.fee_recipient,
            protocol_fee_bps: config.protocol_fee_bps,
            max_claim_lifetime_seconds: config.max_claim_lifetime_seconds,
            paused: config.paused,
        });
        Ok(())
    }

    pub fn set_supported_mint(ctx: Context<AdminOnly>, mint: Pubkey, enabled: bool) -> Result<()> {
        require!(
            mint != Pubkey::default() && mint != native_sol_sentinel(),
            GhostLinksError::UnsupportedMint
        );
        let config = &mut ctx.accounts.config;
        let listed = config.supported_mints.contains(&mint);
        if enabled && !listed {
            require!(
                config.supported_mints.len() < MAX_SUPPORTED_MINTS,
                GhostLinksError::MintListFull
            );
            config.supported_mints.push(mint);
        } else if !enabled && listed {
            config.supported_mints.retain(|m| m != &mint);
        }
        Ok(())
    }

    pub fn create_sol_claim(
        ctx: Context<CreateSolClaim>,
        bearer_pubkey: Pubkey,
        nonce: u64,
        amount: u64,
        expires_at: i64,
    ) -> Result<()> {
        let config = &ctx.accounts.config;
        let now = Clock::get()?.unix_timestamp;

        require!(!config.paused, GhostLinksError::ProtocolPaused);
        validate_bearer(&bearer_pubkey, &ctx.accounts.creator.key())?;
        require!(nonce != 0, GhostLinksError::InvalidNonce);
        require!(amount > 0, GhostLinksError::ZeroAmount);
        require!(
            amount >= config.min_sol_lamports,
            GhostLinksError::AmountBelowMinimum
        );
        require!(
            amount <= config.max_sol_lamports,
            GhostLinksError::AmountAboveMaximum
        );
        validate_expiry(expires_at, now, config.max_claim_lifetime_seconds)?;

        let fee = compute_protocol_fee(amount, config.protocol_fee_bps)
            .ok_or(GhostLinksError::MathOverflow)?;
        amount
            .checked_add(fee)
            .ok_or(GhostLinksError::MathOverflow)?;

        // Escrow the amount inside the claim PDA account itself.
        system_program::transfer(
            CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.creator.to_account_info(),
                    to: ctx.accounts.claim.to_account_info(),
                },
            ),
            amount,
        )?;
        if fee > 0 {
            system_program::transfer(
                CpiContext::new(
                    ctx.accounts.system_program.to_account_info(),
                    Transfer {
                        from: ctx.accounts.creator.to_account_info(),
                        to: ctx.accounts.fee_recipient.to_account_info(),
                    },
                ),
                fee,
            )?;
        }

        let claim = &mut ctx.accounts.claim;
        claim.version = 2;
        claim.creator = ctx.accounts.creator.key();
        claim.asset_mint = native_sol_sentinel();
        claim.bearer_pubkey = bearer_pubkey;
        claim.nonce = nonce;
        claim.amount = amount;
        claim.protocol_fee = fee;
        claim.created_at = now;
        claim.expires_at = expires_at;
        claim.bump = ctx.bumps.claim;

        emit!(ClaimCreated {
            claim: claim.key(),
            bearer_pubkey,
            nonce,
            creator: claim.creator,
            asset_mint: claim.asset_mint,
            amount,
            protocol_fee: fee,
            created_at: now,
            expires_at,
        });
        Ok(())
    }

    pub fn create_spl_claim(
        ctx: Context<CreateSplClaim>,
        bearer_pubkey: Pubkey,
        nonce: u64,
        amount: u64,
        expires_at: i64,
    ) -> Result<()> {
        let config = &ctx.accounts.config;
        let now = Clock::get()?.unix_timestamp;

        require!(!config.paused, GhostLinksError::ProtocolPaused);
        validate_bearer(&bearer_pubkey, &ctx.accounts.creator.key())?;
        require!(nonce != 0, GhostLinksError::InvalidNonce);
        require!(amount > 0, GhostLinksError::ZeroAmount);
        require!(
            config.is_mint_supported(&ctx.accounts.mint.key()),
            GhostLinksError::UnsupportedMint
        );
        validate_expiry(expires_at, now, config.max_claim_lifetime_seconds)?;

        let fee = compute_protocol_fee(amount, config.protocol_fee_bps)
            .ok_or(GhostLinksError::MathOverflow)?;
        amount
            .checked_add(fee)
            .ok_or(GhostLinksError::MathOverflow)?;

        let decimals = ctx.accounts.mint.decimals;
        token::transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                TransferChecked {
                    from: ctx.accounts.creator_token_account.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.escrow_token_account.to_account_info(),
                    authority: ctx.accounts.creator.to_account_info(),
                },
            ),
            amount,
            decimals,
        )?;
        if fee > 0 {
            token::transfer_checked(
                CpiContext::new(
                    ctx.accounts.token_program.to_account_info(),
                    TransferChecked {
                        from: ctx.accounts.creator_token_account.to_account_info(),
                        mint: ctx.accounts.mint.to_account_info(),
                        to: ctx.accounts.fee_token_account.to_account_info(),
                        authority: ctx.accounts.creator.to_account_info(),
                    },
                ),
                fee,
                decimals,
            )?;
        }

        let claim = &mut ctx.accounts.claim;
        claim.version = 2;
        claim.creator = ctx.accounts.creator.key();
        claim.asset_mint = ctx.accounts.mint.key();
        claim.bearer_pubkey = bearer_pubkey;
        claim.nonce = nonce;
        claim.amount = amount;
        claim.protocol_fee = fee;
        claim.created_at = now;
        claim.expires_at = expires_at;
        claim.bump = ctx.bumps.claim;

        emit!(ClaimCreated {
            claim: claim.key(),
            bearer_pubkey,
            nonce,
            creator: claim.creator,
            asset_mint: claim.asset_mint,
            amount,
            protocol_fee: fee,
            created_at: now,
            expires_at,
        });
        Ok(())
    }

    /// Claim escrowed SOL. Authorization: an Ed25519 signature by the bearer
    /// key over the canonical message binding (genesis, program, claim PDA,
    /// recipient, nonce, expiry) — verified by the native ed25519 program in
    /// the immediately preceding instruction. The claim account is closed;
    /// rent returns to the creator. No signer requirement beyond a fee payer.
    pub fn claim_sol(ctx: Context<ClaimSol>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let claim = &ctx.accounts.claim;
        require!(!claim.is_expired(now), GhostLinksError::ClaimExpired);

        require_claim_authorization(
            &ctx.accounts.instructions_sysvar,
            &ctx.accounts.config,
            claim,
            &claim.key(),
            &ctx.accounts.recipient.key(),
        )?;

        let amount = claim.amount;
        // Move the escrowed amount to the recipient; Anchor's `close`
        // constraint then returns the remaining rent to the creator and
        // deletes the account — double claims become account-not-found.
        ctx.accounts
            .claim
            .to_account_info()
            .sub_lamports(amount)?;
        ctx.accounts.recipient.add_lamports(amount)?;

        emit!(ClaimClaimed {
            claim: ctx.accounts.claim.key(),
            recipient: ctx.accounts.recipient.key(),
            creator: ctx.accounts.creator.key(),
            asset_mint: ctx.accounts.claim.asset_mint,
            amount,
            claimed_at: now,
        });
        Ok(())
    }

    /// Claim escrowed SPL tokens. The authorized recipient in the signed
    /// message is the OWNER of `recipient_token_account`.
    pub fn claim_spl(ctx: Context<ClaimSpl>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        {
            let claim = &ctx.accounts.claim;
            require!(!claim.is_expired(now), GhostLinksError::ClaimExpired);
            require!(
                ctx.accounts.escrow_token_account.amount == claim.amount,
                GhostLinksError::EscrowBalanceMismatch
            );
            require_claim_authorization(
                &ctx.accounts.instructions_sysvar,
                &ctx.accounts.config,
                claim,
                &claim.key(),
                &ctx.accounts.recipient_token_account.owner,
            )?;
        }

        let claim = &ctx.accounts.claim;
        let amount = claim.amount;
        let bearer = claim.bearer_pubkey;
        let bump = claim.bump;
        let claim_key = claim.key();
        let asset_mint = claim.asset_mint;

        let signer_seeds: &[&[&[u8]]] = &[&[CLAIM_SEED, bearer.as_ref(), &[bump]]];
        token::transfer_checked(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                TransferChecked {
                    from: ctx.accounts.escrow_token_account.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.recipient_token_account.to_account_info(),
                    authority: ctx.accounts.claim.to_account_info(),
                },
                signer_seeds,
            ),
            amount,
            ctx.accounts.mint.decimals,
        )?;
        // Escrow ATA is empty; close it, rent to the creator. The claim
        // account itself is closed by the `close = creator` constraint.
        token::close_account(CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            CloseAccount {
                account: ctx.accounts.escrow_token_account.to_account_info(),
                destination: ctx.accounts.creator.to_account_info(),
                authority: ctx.accounts.claim.to_account_info(),
            },
            signer_seeds,
        ))?;

        emit!(ClaimClaimed {
            claim: claim_key,
            recipient: ctx.accounts.recipient_token_account.owner,
            creator: ctx.accounts.creator.key(),
            asset_mint,
            amount,
            claimed_at: now,
        });
        Ok(())
    }

    /// Refund an expired claim to its creator. Closes the claim account
    /// (escrow + rent both return to the creator via `close`).
    pub fn refund_sol(ctx: Context<RefundSol>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let claim = &ctx.accounts.claim;
        require!(claim.is_expired(now), GhostLinksError::ClaimNotExpired);

        emit!(ClaimRefunded {
            claim: claim.key(),
            creator: claim.creator,
            asset_mint: claim.asset_mint,
            amount: claim.amount,
            refunded_at: now,
        });
        Ok(())
    }

    pub fn refund_spl(ctx: Context<RefundSpl>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        {
            let claim = &ctx.accounts.claim;
            require!(claim.is_expired(now), GhostLinksError::ClaimNotExpired);
            require!(
                ctx.accounts.escrow_token_account.amount == claim.amount,
                GhostLinksError::EscrowBalanceMismatch
            );
        }

        let claim = &ctx.accounts.claim;
        let amount = claim.amount;
        let bearer = claim.bearer_pubkey;
        let bump = claim.bump;
        let claim_key = claim.key();
        let asset_mint = claim.asset_mint;

        let signer_seeds: &[&[&[u8]]] = &[&[CLAIM_SEED, bearer.as_ref(), &[bump]]];
        token::transfer_checked(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                TransferChecked {
                    from: ctx.accounts.escrow_token_account.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.creator_token_account.to_account_info(),
                    authority: ctx.accounts.claim.to_account_info(),
                },
                signer_seeds,
            ),
            amount,
            ctx.accounts.mint.decimals,
        )?;
        token::close_account(CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            CloseAccount {
                account: ctx.accounts.escrow_token_account.to_account_info(),
                destination: ctx.accounts.creator.to_account_info(),
                authority: ctx.accounts.claim.to_account_info(),
            },
            signer_seeds,
        ))?;

        emit!(ClaimRefunded {
            claim: claim_key,
            creator: ctx.accounts.creator.key(),
            asset_mint,
            amount,
            refunded_at: now,
        });
        Ok(())
    }
}

fn validate_bearer(bearer: &Pubkey, creator: &Pubkey) -> Result<()> {
    require!(
        *bearer != Pubkey::default() && bearer != creator && *bearer != native_sol_sentinel(),
        GhostLinksError::InvalidBearerKey
    );
    Ok(())
}

fn validate_expiry(expires_at: i64, now: i64, max_lifetime: i64) -> Result<()> {
    // Every claim MUST expire: zero (or any past/present value) is rejected,
    // so no transfer can be permanently trapped by a lost link.
    require!(expires_at > now, GhostLinksError::InvalidExpiration);
    let lifetime = expires_at
        .checked_sub(now)
        .ok_or(GhostLinksError::MathOverflow)?;
    require!(lifetime <= max_lifetime, GhostLinksError::ExpiryTooLong);
    Ok(())
}

// ── Account contexts ─────────────────────────────────────────────────────────

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Debug, Default)]
pub struct UpdateConfigParams {
    pub protocol_fee_bps: Option<u16>,
    pub fee_recipient: Option<Pubkey>,
    pub min_sol_lamports: Option<u64>,
    pub max_sol_lamports: Option<u64>,
    pub max_claim_lifetime_seconds: Option<i64>,
    pub paused: Option<bool>,
    pub new_admin: Option<Pubkey>,
}

#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(
        init,
        payer = admin,
        space = ProtocolConfig::SPACE,
        seeds = [CONFIG_SEED],
        bump
    )]
    pub config: Account<'info, ProtocolConfig>,
    /// CHECK: only the address is stored as the fee destination.
    pub fee_recipient: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AdminOnly<'info> {
    pub admin: Signer<'info>,
    #[account(
        mut,
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = admin @ GhostLinksError::Unauthorized
    )]
    pub config: Account<'info, ProtocolConfig>,
}

#[derive(Accounts)]
#[instruction(bearer_pubkey: Pubkey)]
pub struct CreateSolClaim<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, ProtocolConfig>,
    #[account(
        init,
        payer = creator,
        space = GhostClaim::SPACE,
        seeds = [CLAIM_SEED, bearer_pubkey.as_ref()],
        bump
    )]
    pub claim: Account<'info, GhostClaim>,
    /// CHECK: must be exactly the configured fee recipient.
    #[account(mut, address = config.fee_recipient @ GhostLinksError::InvalidFeeRecipient)]
    pub fee_recipient: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(bearer_pubkey: Pubkey)]
pub struct CreateSplClaim<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, ProtocolConfig>,
    // Account<Mint> forces owner == classic SPL Token program, so Token-2022
    // mints are rejected at the account level (documented v1 limitation).
    pub mint: Account<'info, Mint>,
    #[account(
        init,
        payer = creator,
        space = GhostClaim::SPACE,
        seeds = [CLAIM_SEED, bearer_pubkey.as_ref()],
        bump
    )]
    pub claim: Account<'info, GhostClaim>,
    #[account(
        init,
        payer = creator,
        associated_token::mint = mint,
        associated_token::authority = claim
    )]
    pub escrow_token_account: Account<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = mint,
        constraint = creator_token_account.owner == creator.key() @ GhostLinksError::Unauthorized
    )]
    pub creator_token_account: Account<'info, TokenAccount>,
    /// CHECK: must be exactly the configured fee recipient (ATA authority).
    #[account(address = config.fee_recipient @ GhostLinksError::InvalidFeeRecipient)]
    pub fee_recipient: UncheckedAccount<'info>,
    #[account(
        init_if_needed,
        payer = creator,
        associated_token::mint = mint,
        associated_token::authority = fee_recipient
    )]
    pub fee_token_account: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ClaimSol<'info> {
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, ProtocolConfig>,
    #[account(
        mut,
        seeds = [CLAIM_SEED, claim.bearer_pubkey.as_ref()],
        bump = claim.bump,
        has_one = creator @ GhostLinksError::Unauthorized,
        close = creator
    )]
    pub claim: Account<'info, GhostClaim>,
    /// CHECK: rent/close destination; must equal claim.creator (has_one).
    #[account(mut)]
    pub creator: UncheckedAccount<'info>,
    // SystemAccount: recipient must be a plain wallet, not a program/token
    // account. No signature required — authorization is the bearer signature.
    #[account(
        mut,
        constraint = recipient.key() != claim.key() @ GhostLinksError::InvalidRecipient
    )]
    pub recipient: SystemAccount<'info>,
    /// CHECK: verified by the checked instructions-sysvar loader AND pinned
    /// by address to defeat sysvar substitution.
    #[account(address = INSTRUCTIONS_SYSVAR_ID @ GhostLinksError::MalformedSignatureVerification)]
    pub instructions_sysvar: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct ClaimSpl<'info> {
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, ProtocolConfig>,
    #[account(
        mut,
        seeds = [CLAIM_SEED, claim.bearer_pubkey.as_ref()],
        bump = claim.bump,
        has_one = creator @ GhostLinksError::Unauthorized,
        close = creator
    )]
    pub claim: Account<'info, GhostClaim>,
    #[account(address = claim.asset_mint @ GhostLinksError::UnsupportedMint)]
    pub mint: Account<'info, Mint>,
    // The associated_token constraints re-derive the canonical escrow ATA
    // address, defeating token-account substitution.
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = claim
    )]
    pub escrow_token_account: Account<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = mint,
        constraint = recipient_token_account.key() != escrow_token_account.key()
            @ GhostLinksError::InvalidRecipient
    )]
    pub recipient_token_account: Account<'info, TokenAccount>,
    /// CHECK: rent/close destination; must equal claim.creator (has_one).
    #[account(mut)]
    pub creator: UncheckedAccount<'info>,
    /// CHECK: verified by the checked instructions-sysvar loader AND pinned
    /// by address to defeat sysvar substitution.
    #[account(address = INSTRUCTIONS_SYSVAR_ID @ GhostLinksError::MalformedSignatureVerification)]
    pub instructions_sysvar: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct RefundSol<'info> {
    #[account(
        mut,
        seeds = [CLAIM_SEED, claim.bearer_pubkey.as_ref()],
        bump = claim.bump,
        has_one = creator @ GhostLinksError::Unauthorized,
        close = creator
    )]
    pub claim: Account<'info, GhostClaim>,
    #[account(mut)]
    pub creator: Signer<'info>,
}

#[derive(Accounts)]
pub struct RefundSpl<'info> {
    #[account(
        mut,
        seeds = [CLAIM_SEED, claim.bearer_pubkey.as_ref()],
        bump = claim.bump,
        has_one = creator @ GhostLinksError::Unauthorized,
        close = creator
    )]
    pub claim: Account<'info, GhostClaim>,
    #[account(address = claim.asset_mint @ GhostLinksError::UnsupportedMint)]
    pub mint: Account<'info, Mint>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = claim
    )]
    pub escrow_token_account: Account<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = mint,
        constraint = creator_token_account.owner == creator.key() @ GhostLinksError::Unauthorized
    )]
    pub creator_token_account: Account<'info, TokenAccount>,
    #[account(mut)]
    pub creator: Signer<'info>,
    pub token_program: Program<'info, Token>,
}

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::{Signature, Verifier, VerifyingKey};

    #[derive(serde::Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Vector {
        name: String,
        seed_hex: String,
        bearer_pubkey_hex: String,
        expected_pda: String,
        pda_bump: u8,
        nonce: String,
        expires_at: i64,
        recipient_hex: String,
        genesis_hash_hex: String,
        expected_message_hex: String,
        signature_hex: String,
    }

    #[derive(serde::Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct VectorFile {
        domain: String,
        program_id: String,
        vectors: Vec<Vector>,
    }

    fn load() -> VectorFile {
        let raw = include_str!("../../../packages/shared/test-vectors/bearer-claims.json");
        serde_json::from_str(raw).unwrap()
    }

    fn hex_bytes(s: &str) -> Vec<u8> {
        (0..s.len())
            .step_by(2)
            .map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap())
            .collect()
    }

    fn hex32(s: &str) -> [u8; 32] {
        hex_bytes(s).try_into().unwrap()
    }

    #[test]
    fn message_and_pda_match_cross_language_vectors() {
        let file = load();
        assert_eq!(file.domain.as_bytes(), CLAIM_AUTH_DOMAIN);
        assert_eq!(file.program_id, crate::ID.to_string());
        assert!(file.vectors.len() >= 4);
        for v in &file.vectors {
            let bearer = Pubkey::new_from_array(hex32(&v.bearer_pubkey_hex));
            let (pda, bump) =
                Pubkey::find_program_address(&[CLAIM_SEED, bearer.as_ref()], &crate::ID);
            assert_eq!(pda.to_string(), v.expected_pda, "{}", v.name);
            assert_eq!(bump, v.pda_bump, "{}", v.name);

            let message = build_claim_message(
                &hex32(&v.genesis_hash_hex),
                &crate::ID,
                &pda,
                &Pubkey::new_from_array(hex32(&v.recipient_hex)),
                v.nonce.parse().unwrap(),
                v.expires_at,
            );
            assert_eq!(
                message.as_ref(),
                hex_bytes(&v.expected_message_hex).as_slice(),
                "{}",
                v.name
            );
        }
    }

    #[test]
    fn vector_signatures_verify_against_bearer_keys() {
        // Proves the TS signing path and the Rust message construction agree
        // cryptographically, not just byte-wise.
        for v in &load().vectors {
            let key = VerifyingKey::from_bytes(&hex32(&v.bearer_pubkey_hex)).unwrap();
            let sig = Signature::from_bytes(&hex_bytes(&v.signature_hex).try_into().unwrap());
            let msg = hex_bytes(&v.expected_message_hex);
            key.verify(&msg, &sig).expect(&v.name);
        }
    }

    #[test]
    fn fee_math_is_checked_and_floors() {
        assert_eq!(compute_protocol_fee(1_000_000_000, 25), Some(2_500_000));
        assert_eq!(compute_protocol_fee(399, 25), Some(0));
        assert_eq!(compute_protocol_fee(0, 500), Some(0));
        assert_eq!(compute_protocol_fee(u64::MAX, 500), Some(u64::MAX / 20));
    }

    #[test]
    fn expiry_is_mandatory_and_bounded() {
        let max = 30 * 24 * 3600;
        // zero expiry rejected
        assert!(validate_expiry(0, 1_000, max).is_err());
        // past / present rejected
        assert!(validate_expiry(999, 1_000, max).is_err());
        assert!(validate_expiry(1_000, 1_000, max).is_err());
        // valid window accepted, inclusive at the max
        assert!(validate_expiry(1_001, 1_000, max).is_ok());
        assert!(validate_expiry(1_000 + max, 1_000, max).is_ok());
        // beyond max rejected
        assert!(validate_expiry(1_000 + max + 1, 1_000, max).is_err());
    }

    #[test]
    fn claim_account_size_is_documented() {
        // 8 discriminator + 1 version + 32*3 pubkeys + 8 nonce + 8 amount
        // + 8 fee + 8 created + 8 expires + 1 bump = 146 bytes.
        // Rent (~0.00190 SOL at 6960 lamports/byte-year basis) is fully
        // returned to the creator on settlement (close = creator).
        assert_eq!(GhostClaim::SPACE, 146);
    }
}
