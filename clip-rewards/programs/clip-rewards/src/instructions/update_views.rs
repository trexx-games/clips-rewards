//! Oracle atualiza métricas; valida instrução Ed25519 nativa (índice 0) e anti-replay.

use anchor_lang::prelude::*;
use anchor_lang::solana_program::sysvar::instructions::{load_instruction_at_checked, ID as IX_SYSVAR_ID};

use crate::errors::ClipRewardsError;
use crate::state::Clip;
use crate::state::Config;
use crate::utils::{ed25519_verify_program_id, oracle_signed_hash, parse_ed25519_instruction_data};
use crate::ViewsUpdated;

#[derive(Accounts)]
pub struct UpdateViews<'info> {
    #[account(mut)]
    pub oracle: Signer<'info>,
    #[account(
        mut,
        seeds = [
            b"clip",
            clip.creator.as_ref(),
            &anchor_lang::solana_program::hash::hash(clip.video_id.as_bytes()).to_bytes(),
        ],
        bump = clip.bump,
    )]
    pub clip: Account<'info, Clip>,
    #[account(
        seeds = [b"config"],
        bump = config.bump,
        constraint = config.oracle_pubkey == oracle.key() @ ClipRewardsError::Unauthorized,
    )]
    pub config: Account<'info, Config>,
    /// CHECK: sysvar de instruções (introspecção da ix Ed25519 no índice 0).
    #[account(address = IX_SYSVAR_ID)]
    pub instructions: UncheckedAccount<'info>,
}

pub fn handle_update_views(
    ctx: Context<UpdateViews>,
    views: u64,
    likes: u64,
    shares: u64,
    _signature: [u8; 64],
    timestamp: i64,
) -> Result<()> {
    let clock = Clock::get()?;

    require!(ctx.accounts.clip.is_active, ClipRewardsError::ClipInactive);

    let now = clock.unix_timestamp;
    let drift = now
        .checked_sub(timestamp)
        .ok_or(error!(ClipRewardsError::StaleOracleData))?;
    require!(drift <= 86_400, ClipRewardsError::StaleOracleData);

    require!(
        views >= ctx.accounts.clip.total_views,
        ClipRewardsError::ViewsDecreased
    );

    let ed_ix =
        load_instruction_at_checked(0, &ctx.accounts.instructions.to_account_info())
            .map_err(|_| error!(ClipRewardsError::InvalidOracleSignature))?;
    require!(
        ed_ix.program_id == ed25519_verify_program_id(),
        ClipRewardsError::InvalidOracleSignature
    );

    let (pk, msg, _sig_comp) = parse_ed25519_instruction_data(&ed_ix.data)?;
    require!(
        pk == ctx.accounts.config.oracle_pubkey,
        ClipRewardsError::InvalidOracleSignature
    );

    let expected = oracle_signed_hash(
        &ctx.accounts.clip.video_id,
        views,
        likes,
        shares,
        timestamp,
    );
    require!(
        msg.len() == 32 && msg.as_slice() == expected.as_ref(),
        ClipRewardsError::InvalidOracleSignature
    );

    let clip = &mut ctx.accounts.clip;
    clip.total_views = views;
    clip.likes = likes;
    clip.shares = shares;
    clip.last_update = timestamp;

    emit!(ViewsUpdated {
        clip: clip.key(),
        views,
        timestamp,
    });

    Ok(())
}
