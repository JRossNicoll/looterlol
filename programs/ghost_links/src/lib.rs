//! ghost_links — non-custodial bearer-claim escrow for SOL and SPL tokens.
//!
//! A creator deposits funds into a PDA derived from a hash commitment of a
//! 32-byte secret. Whoever presents the preimage (the "claim link" secret)
//! can direct the funds to any recipient. After expiry, only the creator can
//! refund. No off-chain party — including the operators of the Ghost Links
//! web app — ever has authority over escrowed funds.
//!
//! Known, documented limitation (docs/THREAT_MODEL.md): presenting the
//! preimage reveals it in the transaction, so a malicious RPC could attempt
//! to front-run an in-flight claim. Use a trusted RPC endpoint to claim.

use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer};
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, CloseAccount, Mint, Token, TokenAccount, TransferChecked};

pub mod errors;
pub mod events;
pub mod state;

use errors::GhostLinksError;
use events::*;
use state::*;

declare_id!("3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy");

#[program]
pub mod ghost_links {
    use super::*;

    pub fn initialize_config(
        ctx: Context<InitializeConfig>,
        protocol_fee_bps: u16,
        min_sol_lamports: u64,
        max_sol_lamports: u64,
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

        let config = &mut ctx.accounts.config;
        config.admin = ctx.accounts.admin.key();
        config.fee_recipient = ctx.accounts.fee_recipient.key();
        config.protocol_fee_bps = protocol_fee_bps;
        config.min_sol_lamports = min_sol_lamports;
        config.max_sol_lamports = max_sol_lamports;
        config.paused = false;
        config.supported_mints = Vec::new();
        config.bump = ctx.bumps.config;

        emit!(ConfigUpdated {
            admin: config.admin,
            fee_recipient: config.fee_recipient,
            protocol_fee_bps: config.protocol_fee_bps,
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
        // Pause blocks NEW deposits only; claim/refund paths never read it.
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
        commitment: [u8; 32],
        amount: u64,
        expires_at: i64,
    ) -> Result<()> {
        let config = &ctx.accounts.config;
        let now = Clock::get()?.unix_timestamp;

        require!(!config.paused, GhostLinksError::ProtocolPaused);
        require!(commitment != [0u8; 32], GhostLinksError::InvalidCommitment);
        require!(amount > 0, GhostLinksError::ZeroAmount);
        require!(
            amount >= config.min_sol_lamports,
            GhostLinksError::AmountBelowMinimum
        );
        require!(
            amount <= config.max_sol_lamports,
            GhostLinksError::AmountAboveMaximum
        );
        validate_expiry(expires_at, now)?;

        let fee = compute_protocol_fee(amount, config.protocol_fee_bps)
            .ok_or(GhostLinksError::MathOverflow)?;
        // Sender must cover amount + fee (+ rent + network fee); the recipient
        // receives exactly `amount`.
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
        claim.version = 1;
        claim.creator = ctx.accounts.creator.key();
        claim.asset_mint = native_sol_sentinel();
        claim.commitment = commitment;
        claim.amount = amount;
        claim.protocol_fee = fee;
        claim.created_at = now;
        claim.expires_at = expires_at;
        claim.claimed_at = 0;
        claim.refunded_at = 0;
        claim.status = ClaimStatus::Created;
        claim.bump = ctx.bumps.claim;

        emit!(ClaimCreated {
            claim: claim.key(),
            commitment,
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
        commitment: [u8; 32],
        amount: u64,
        expires_at: i64,
    ) -> Result<()> {
        let config = &ctx.accounts.config;
        let now = Clock::get()?.unix_timestamp;

        require!(!config.paused, GhostLinksError::ProtocolPaused);
        require!(commitment != [0u8; 32], GhostLinksError::InvalidCommitment);
        require!(amount > 0, GhostLinksError::ZeroAmount);
        require!(
            config.is_mint_supported(&ctx.accounts.mint.key()),
            GhostLinksError::UnsupportedMint
        );
        validate_expiry(expires_at, now)?;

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
        claim.version = 1;
        claim.creator = ctx.accounts.creator.key();
        claim.asset_mint = ctx.accounts.mint.key();
        claim.commitment = commitment;
        claim.amount = amount;
        claim.protocol_fee = fee;
        claim.created_at = now;
        claim.expires_at = expires_at;
        claim.claimed_at = 0;
        claim.refunded_at = 0;
        claim.status = ClaimStatus::Created;
        claim.bump = ctx.bumps.claim;

        emit!(ClaimCreated {
            claim: claim.key(),
            commitment,
            creator: claim.creator,
            asset_mint: claim.asset_mint,
            amount,
            protocol_fee: fee,
            created_at: now,
            expires_at,
        });
        Ok(())
    }

    pub fn claim_sol(ctx: Context<ClaimSol>, secret: [u8; 32]) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let claim = &mut ctx.accounts.claim;

        require!(
            claim.status == ClaimStatus::Created,
            GhostLinksError::ClaimNotActive
        );
        require!(!claim.is_expired(now), GhostLinksError::ClaimExpired);
        // The commitment is recomputed on-chain from the presented secret.
        // No client-side validity assertion is ever trusted.
        require!(
            compute_commitment(&secret) == claim.commitment,
            GhostLinksError::CommitmentMismatch
        );

        // Effects before interactions: mark claimed, then move funds.
        claim.status = ClaimStatus::Claimed;
        claim.claimed_at = now;
        let amount = claim.amount;

        // The claim PDA account holds rent + amount; debit exactly `amount`
        // so the account stays rent-exempt and the record stays alive.
        claim.to_account_info().sub_lamports(amount)?;
        ctx.accounts.recipient.add_lamports(amount)?;

        emit!(ClaimStatusChanged {
            claim: claim.key(),
            previous: ClaimStatus::Created,
            next: ClaimStatus::Claimed,
        });
        emit!(ClaimClaimed {
            claim: claim.key(),
            recipient: ctx.accounts.recipient.key(),
            asset_mint: claim.asset_mint,
            amount,
            claimed_at: now,
        });
        Ok(())
    }

    pub fn claim_spl(ctx: Context<ClaimSpl>, secret: [u8; 32]) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;

        {
            let claim = &ctx.accounts.claim;
            require!(
                claim.status == ClaimStatus::Created,
                GhostLinksError::ClaimNotActive
            );
            require!(!claim.is_expired(now), GhostLinksError::ClaimExpired);
            require!(
                compute_commitment(&secret) == claim.commitment,
                GhostLinksError::CommitmentMismatch
            );
            require!(
                ctx.accounts.escrow_token_account.amount == claim.amount,
                GhostLinksError::EscrowBalanceMismatch
            );
        }

        let claim = &mut ctx.accounts.claim;
        claim.status = ClaimStatus::Claimed;
        claim.claimed_at = now;
        let amount = claim.amount;
        let commitment = claim.commitment;
        let bump = claim.bump;
        let claim_key = claim.key();
        let asset_mint = claim.asset_mint;

        let signer_seeds: &[&[&[u8]]] = &[&[CLAIM_SEED, commitment.as_ref(), &[bump]]];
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
        // Escrow ATA is empty now; close it and return its rent to the creator.
        token::close_account(CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            CloseAccount {
                account: ctx.accounts.escrow_token_account.to_account_info(),
                destination: ctx.accounts.creator.to_account_info(),
                authority: ctx.accounts.claim.to_account_info(),
            },
            signer_seeds,
        ))?;

        emit!(ClaimStatusChanged {
            claim: claim_key,
            previous: ClaimStatus::Created,
            next: ClaimStatus::Claimed,
        });
        emit!(ClaimClaimed {
            claim: claim_key,
            recipient: ctx.accounts.recipient_token_account.owner,
            asset_mint,
            amount,
            claimed_at: now,
        });
        Ok(())
    }

    pub fn refund_sol(ctx: Context<RefundSol>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let claim = &mut ctx.accounts.claim;

        require!(
            claim.status == ClaimStatus::Created,
            GhostLinksError::ClaimNotActive
        );
        require!(
            claim.expires_at != NO_EXPIRY,
            GhostLinksError::RefundImpossibleNoExpiry
        );
        require!(claim.is_expired(now), GhostLinksError::ClaimNotExpired);

        claim.status = ClaimStatus::Refunded;
        claim.refunded_at = now;
        let amount = claim.amount;

        claim.to_account_info().sub_lamports(amount)?;
        ctx.accounts
            .creator
            .to_account_info()
            .add_lamports(amount)?;

        emit!(ClaimStatusChanged {
            claim: claim.key(),
            previous: ClaimStatus::Created,
            next: ClaimStatus::Refunded,
        });
        emit!(ClaimRefunded {
            claim: claim.key(),
            creator: claim.creator,
            asset_mint: claim.asset_mint,
            amount,
            refunded_at: now,
        });
        Ok(())
    }

    pub fn refund_spl(ctx: Context<RefundSpl>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;

        {
            let claim = &ctx.accounts.claim;
            require!(
                claim.status == ClaimStatus::Created,
                GhostLinksError::ClaimNotActive
            );
            require!(
                claim.expires_at != NO_EXPIRY,
                GhostLinksError::RefundImpossibleNoExpiry
            );
            require!(claim.is_expired(now), GhostLinksError::ClaimNotExpired);
            require!(
                ctx.accounts.escrow_token_account.amount == claim.amount,
                GhostLinksError::EscrowBalanceMismatch
            );
        }

        let claim = &mut ctx.accounts.claim;
        claim.status = ClaimStatus::Refunded;
        claim.refunded_at = now;
        let amount = claim.amount;
        let commitment = claim.commitment;
        let bump = claim.bump;
        let claim_key = claim.key();
        let asset_mint = claim.asset_mint;

        let signer_seeds: &[&[&[u8]]] = &[&[CLAIM_SEED, commitment.as_ref(), &[bump]]];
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

        emit!(ClaimStatusChanged {
            claim: claim_key,
            previous: ClaimStatus::Created,
            next: ClaimStatus::Refunded,
        });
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

fn validate_expiry(expires_at: i64, now: i64) -> Result<()> {
    if expires_at == NO_EXPIRY {
        return Ok(());
    }
    require!(expires_at > now, GhostLinksError::InvalidExpiration);
    let horizon = now
        .checked_add(MAX_EXPIRY_HORIZON_SECONDS)
        .ok_or(GhostLinksError::MathOverflow)?;
    require!(expires_at <= horizon, GhostLinksError::ExpirationTooFar);
    Ok(())
}

// ── Account contexts ─────────────────────────────────────────────────────────

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Debug, Default)]
pub struct UpdateConfigParams {
    pub protocol_fee_bps: Option<u16>,
    pub fee_recipient: Option<Pubkey>,
    pub min_sol_lamports: Option<u64>,
    pub max_sol_lamports: Option<u64>,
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
#[instruction(commitment: [u8; 32])]
pub struct CreateSolClaim<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, ProtocolConfig>,
    // `init` on seeds ["ghost-link", commitment] makes duplicate commitments
    // and account re-initialization structurally impossible.
    #[account(
        init,
        payer = creator,
        space = GhostClaim::SPACE,
        seeds = [CLAIM_SEED, commitment.as_ref()],
        bump
    )]
    pub claim: Account<'info, GhostClaim>,
    /// CHECK: must be exactly the configured fee recipient.
    #[account(mut, address = config.fee_recipient @ GhostLinksError::InvalidFeeRecipient)]
    pub fee_recipient: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(commitment: [u8; 32])]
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
        seeds = [CLAIM_SEED, commitment.as_ref()],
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
    #[account(
        mut,
        seeds = [CLAIM_SEED, claim.commitment.as_ref()],
        bump = claim.bump
    )]
    pub claim: Account<'info, GhostClaim>,
    // SystemAccount: recipient must be a plain wallet, not a program/token
    // account. No signature required — this is a bearer instrument.
    #[account(
        mut,
        constraint = recipient.key() != claim.key() @ GhostLinksError::InvalidRecipient
    )]
    pub recipient: SystemAccount<'info>,
}

#[derive(Accounts)]
pub struct ClaimSpl<'info> {
    #[account(
        mut,
        seeds = [CLAIM_SEED, claim.commitment.as_ref()],
        bump = claim.bump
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
    /// CHECK: rent destination for the closed escrow ATA; must be the creator.
    #[account(mut, address = claim.creator @ GhostLinksError::Unauthorized)]
    pub creator: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct RefundSol<'info> {
    #[account(
        mut,
        seeds = [CLAIM_SEED, claim.commitment.as_ref()],
        bump = claim.bump,
        has_one = creator @ GhostLinksError::Unauthorized
    )]
    pub claim: Account<'info, GhostClaim>,
    #[account(mut)]
    pub creator: Signer<'info>,
}

#[derive(Accounts)]
pub struct RefundSpl<'info> {
    #[account(
        mut,
        seeds = [CLAIM_SEED, claim.commitment.as_ref()],
        bump = claim.bump,
        has_one = creator @ GhostLinksError::Unauthorized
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

    #[derive(serde::Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Vector {
        name: String,
        secret_hex: String,
        commitment_hex: String,
        domain: String,
        program_id: String,
        expected_pda: String,
        pda_bump: u8,
    }

    #[derive(serde::Deserialize)]
    struct VectorFile {
        vectors: Vec<Vector>,
    }

    fn load_vectors() -> Vec<Vector> {
        let raw = include_str!("../../../packages/shared/test-vectors/commitments.json");
        serde_json::from_str::<VectorFile>(raw).unwrap().vectors
    }

    fn hex32(s: &str) -> [u8; 32] {
        let mut out = [0u8; 32];
        for (i, chunk) in s.as_bytes().chunks(2).enumerate() {
            out[i] = u8::from_str_radix(std::str::from_utf8(chunk).unwrap(), 16).unwrap();
        }
        out
    }

    #[test]
    fn commitment_matches_cross_language_vectors() {
        let vectors = load_vectors();
        assert!(vectors.len() >= 6);
        for v in vectors {
            assert_eq!(v.domain.as_bytes(), COMMITMENT_DOMAIN, "{}", v.name);
            let secret = hex32(&v.secret_hex);
            let commitment = compute_commitment(&secret);
            assert_eq!(commitment, hex32(&v.commitment_hex), "{}", v.name);
        }
    }

    #[test]
    fn pda_matches_cross_language_vectors() {
        for v in load_vectors() {
            assert_eq!(v.program_id, crate::ID.to_string(), "{}", v.name);
            let commitment = hex32(&v.commitment_hex);
            let (pda, bump) =
                Pubkey::find_program_address(&[CLAIM_SEED, commitment.as_ref()], &crate::ID);
            assert_eq!(pda.to_string(), v.expected_pda, "{}", v.name);
            assert_eq!(bump, v.pda_bump, "{}", v.name);
        }
    }

    #[test]
    fn fee_math_is_checked_and_floors() {
        assert_eq!(compute_protocol_fee(1_000_000_000, 25), Some(2_500_000));
        assert_eq!(compute_protocol_fee(399, 25), Some(0));
        assert_eq!(compute_protocol_fee(0, 500), Some(0));
        // u64::MAX at max bps stays within u64 thanks to u128 widening + floor.
        assert_eq!(compute_protocol_fee(u64::MAX, 500), Some(u64::MAX / 20));
    }

    #[test]
    fn expiry_semantics() {
        let claim = |expires_at: i64| GhostClaim {
            version: 1,
            creator: Pubkey::default(),
            asset_mint: Pubkey::default(),
            commitment: [1u8; 32],
            amount: 1,
            protocol_fee: 0,
            created_at: 0,
            expires_at,
            claimed_at: 0,
            refunded_at: 0,
            status: ClaimStatus::Created,
            bump: 255,
        };
        // Never-expiring links are claimable forever and never refundable.
        assert!(!claim(NO_EXPIRY).is_expired(i64::MAX));
        // Boundary: claimable through expires_at inclusive, refundable after.
        assert!(!claim(100).is_expired(100));
        assert!(claim(100).is_expired(101));
    }
}
