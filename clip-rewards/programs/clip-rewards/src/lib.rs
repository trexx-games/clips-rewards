//! Ponto de entrada do programa Anchor.

use anchor_lang::prelude::*;

mod errors;
mod instructions;
mod state;
mod utils;

pub use instructions::*;

declare_id!("BZRjXVRZrpz9M68cwrkxyFnLd1WcZNoQUEA8DwkFEEZm");

#[program]
pub mod rewards {
    use anchor_lang::prelude::*;
    use super::*;

    pub fn initialize(ctx: Context<Initialize>, base_rate: u64) -> Result<()> {
        handle_initialize(ctx, base_rate)
    }

    pub fn register_clip(
        ctx: Context<RegisterClip>,
        video_id: String,
        platform: crate::state::Platform,
        originality: crate::state::Originality,
    ) -> Result<()> {
        handle_register_clip(ctx, video_id, platform, originality)
    }

    pub fn update_views(
        ctx: Context<UpdateViews>,
        views: u64,
        likes: u64,
        shares: u64,
        signature: [u8; 64],
        timestamp: i64,
    ) -> Result<()> {
        handle_update_views(ctx, views, likes, shares, signature, timestamp)
    }

    pub fn create_campaign(
        ctx: Context<CreateCampaign>,
        slug: String,
        title: String,
        base_rate: u64,
    ) -> Result<()> {
        handle_create_campaign(ctx, slug, title, base_rate)
    }

    pub fn distribute_reward(ctx: Context<DistributeReward>) -> Result<()> {
        handle_distribute_reward(ctx)
    }

    pub fn set_clip_active(ctx: Context<SetClipActive>, active: bool) -> Result<()> {
        handle_set_clip_active(ctx, active)
    }
}

#[event]
pub struct ViewsUpdated {
    pub clip: Pubkey,
    pub views: u64,
    pub timestamp: i64,
}

#[event]
pub struct RewardDistributed {
    pub clip: Pubkey,
    pub creator: Pubkey,
    pub reward: u64,
    pub delta_views: u64,
}
