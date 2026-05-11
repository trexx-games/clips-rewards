//! Admin: ativa/desativa clipe para bloquear `update_views`.

use anchor_lang::prelude::*;

use crate::errors::ClipRewardsError;
use crate::state::{Clip, Config};

#[derive(Accounts)]
#[instruction(active: bool)]
pub struct SetClipActive<'info> {
    pub authority: Signer<'info>,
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
        constraint = config.authority == authority.key() @ ClipRewardsError::Unauthorized,
    )]
    pub config: Account<'info, Config>,
}

pub fn handle_set_clip_active(ctx: Context<SetClipActive>, active: bool) -> Result<()> {
    ctx.accounts.clip.is_active = active;
    Ok(())
}
