//! Registra um novo clipe (PDA: clip + creator + hash(video_id)).

use anchor_lang::prelude::*;

use crate::errors::ClipRewardsError;
use crate::state::{Campaign, Clip, Originality, Platform};
use crate::utils::video_id_seed;

#[derive(Accounts)]
#[instruction(video_id: String, platform: Platform, originality: Originality)]
pub struct RegisterClip<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(
        init,
        payer = creator,
        space = 8 + Clip::INIT_SPACE,
        seeds = [
            b"clip",
            creator.key().as_ref(),
            &video_id_seed(&video_id),
        ],
        bump
    )]
    pub clip: Account<'info, Clip>,
    /// Campanha à qual o clipe será vinculado.
    #[account(constraint = campaign.is_active @ ClipRewardsError::ClipInactive)]
    pub campaign: Account<'info, Campaign>,
    pub system_program: Program<'info, System>,
}

pub fn handle_register_clip(
    ctx: Context<RegisterClip>,
    video_id: String,
    platform: Platform,
    originality: Originality,
) -> Result<()> {
    require!(video_id.len() <= 64, ClipRewardsError::VideoIdTooLong);

    let clip = &mut ctx.accounts.clip;
    clip.creator = ctx.accounts.creator.key();
    clip.campaign = ctx.accounts.campaign.key();
    clip.video_id = video_id;
    clip.platform = platform;
    clip.originality = originality;
    clip.total_views = 0;
    clip.likes = 0;
    clip.shares = 0;
    clip.last_update = 0;
    clip.total_rewarded = 0;
    clip.views_at_last_reward = 0;
    clip.is_active = true;
    clip.bump = ctx.bumps.clip;

    Ok(())
}
