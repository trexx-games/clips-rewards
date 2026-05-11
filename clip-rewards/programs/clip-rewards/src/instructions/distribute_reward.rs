//! Distribui tokens do vault da campanha (85/10/5) com base em novas views.

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::errors::ClipRewardsError;
use crate::RewardDistributed;
use crate::state::{Campaign, Config};
use crate::utils::{calculate_reward_amount, split_reward_three_ways};

#[derive(Accounts)]
pub struct DistributeReward<'info> {
    #[account(
        mut,
        seeds = [
            b"clip",
            clip.creator.as_ref(),
            &anchor_lang::solana_program::hash::hash(clip.video_id.as_bytes()).to_bytes(),
        ],
        bump = clip.bump,
    )]
    pub clip: Box<Account<'info, crate::state::Clip>>,
    #[account(
        mut,
        constraint = campaign.key() == clip.campaign @ ClipRewardsError::Unauthorized,
    )]
    pub campaign: Box<Account<'info, Campaign>>,
    #[account(
        seeds = [b"config"],
        bump = config.bump,
    )]
    pub config: Account<'info, Config>,
    #[account(
        mut,
        constraint = reward_vault.key() == campaign.reward_vault @ ClipRewardsError::Unauthorized,
        constraint = reward_vault.mint == campaign.reward_mint @ ClipRewardsError::Unauthorized,
    )]
    pub reward_vault: Box<Account<'info, TokenAccount>>,
    /// CHECK: PDA que controla o vault da campanha.
    #[account(seeds = [b"cvault", campaign.key().as_ref()], bump = campaign.vault_bump)]
    pub vault_authority: UncheckedAccount<'info>,
    #[account(
        mut,
        constraint = creator_ata.owner == clip.creator @ ClipRewardsError::Unauthorized,
        constraint = creator_ata.mint == campaign.reward_mint @ ClipRewardsError::Unauthorized,
    )]
    pub creator_ata: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        constraint = platform_ata.owner == config.platform_wallet @ ClipRewardsError::Unauthorized,
        constraint = platform_ata.mint == campaign.reward_mint @ ClipRewardsError::Unauthorized,
    )]
    pub platform_ata: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        constraint = treasury_ata.owner == config.treasury @ ClipRewardsError::Unauthorized,
        constraint = treasury_ata.mint == campaign.reward_mint @ ClipRewardsError::Unauthorized,
    )]
    pub treasury_ata: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_distribute_reward(ctx: Context<DistributeReward>) -> Result<()> {
    require!(ctx.accounts.clip.is_active, ClipRewardsError::ClipInactive);
    require!(ctx.accounts.campaign.is_active, ClipRewardsError::ClipInactive);

    let total_views = ctx.accounts.clip.total_views;
    let views_at_last = ctx.accounts.clip.views_at_last_reward;
    let likes = ctx.accounts.clip.likes;
    let shares = ctx.accounts.clip.shares;
    let creator_pk = ctx.accounts.clip.creator;
    let clip_pubkey = ctx.accounts.clip.key();
    let originality_bp = ctx.accounts.clip.originality.factor_bp();

    let delta_views = total_views
        .checked_sub(views_at_last)
        .ok_or(ClipRewardsError::MathError)?;
    require!(delta_views > 0, ClipRewardsError::ZeroReward);

    let base_rate = ctx.accounts.campaign.base_rate;
    let reward = calculate_reward_amount(
        delta_views,
        base_rate,
        total_views,
        likes,
        shares,
        originality_bp,
    )?;

    let pool_balance = ctx.accounts.reward_vault.amount;
    require!(pool_balance >= reward, ClipRewardsError::InsufficientPoolFunds);

    let (to_creator, to_platform, to_treasury) = split_reward_three_ways(reward)?;

    let vault_bump = ctx.accounts.campaign.vault_bump;
    let campaign_key = ctx.accounts.campaign.key();
    let bump_arr = [vault_bump];
    let signer_seeds: &[&[u8]] = &[b"cvault", campaign_key.as_ref(), &bump_arr];
    let signer = &[signer_seeds];

    token::transfer(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.reward_vault.to_account_info(),
                to: ctx.accounts.creator_ata.to_account_info(),
                authority: ctx.accounts.vault_authority.to_account_info(),
            },
            signer,
        ),
        to_creator,
    )?;

    token::transfer(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.reward_vault.to_account_info(),
                to: ctx.accounts.platform_ata.to_account_info(),
                authority: ctx.accounts.vault_authority.to_account_info(),
            },
            signer,
        ),
        to_platform,
    )?;

    token::transfer(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.reward_vault.to_account_info(),
                to: ctx.accounts.treasury_ata.to_account_info(),
                authority: ctx.accounts.vault_authority.to_account_info(),
            },
            signer,
        ),
        to_treasury,
    )?;

    let clip_mut = &mut ctx.accounts.clip;
    clip_mut.views_at_last_reward = total_views;
    clip_mut.total_rewarded = clip_mut
        .total_rewarded
        .checked_add(reward)
        .ok_or(ClipRewardsError::MathError)?;

    let campaign_mut = &mut ctx.accounts.campaign;
    campaign_mut.total_distributed = campaign_mut
        .total_distributed
        .checked_add(reward)
        .ok_or(ClipRewardsError::MathError)?;

    emit!(RewardDistributed {
        clip: clip_pubkey,
        creator: creator_pk,
        reward,
        delta_views,
    });

    Ok(())
}
