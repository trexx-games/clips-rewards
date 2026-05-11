//! Cria uma nova campanha (PDA campaign + vault ATA). Qualquer carteira pode criar.

use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::errors::ClipRewardsError;
use crate::state::Campaign;

#[derive(Accounts)]
#[instruction(slug: String, title: String, base_rate: u64)]
pub struct CreateCampaign<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = 8 + Campaign::INIT_SPACE,
        seeds = [b"campaign", authority.key().as_ref(), slug.as_bytes()],
        bump
    )]
    pub campaign: Account<'info, Campaign>,
    pub reward_mint: Account<'info, Mint>,
    /// CHECK: PDA que controla o vault desta campanha.
    #[account(seeds = [b"cvault", campaign.key().as_ref()], bump)]
    pub vault_authority: UncheckedAccount<'info>,
    #[account(
        init,
        payer = authority,
        associated_token::mint = reward_mint,
        associated_token::authority = vault_authority
    )]
    pub reward_vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handle_create_campaign(
    ctx: Context<CreateCampaign>,
    slug: String,
    title: String,
    base_rate: u64,
) -> Result<()> {
    require!(slug.len() >= 1 && slug.len() <= 32, ClipRewardsError::VideoIdTooLong);
    require!(title.len() >= 1 && title.len() <= 64, ClipRewardsError::VideoIdTooLong);
    require!(base_rate > 0, ClipRewardsError::Unauthorized);

    let campaign = &mut ctx.accounts.campaign;
    campaign.authority      = ctx.accounts.authority.key();
    campaign.reward_mint    = ctx.accounts.reward_mint.key();
    campaign.reward_vault   = ctx.accounts.reward_vault.key();
    campaign.base_rate      = base_rate;
    campaign.total_distributed = 0;
    campaign.is_active      = true;
    campaign.title          = title;
    campaign.bump           = ctx.bumps.campaign;
    campaign.vault_bump     = ctx.bumps.vault_authority;

    Ok(())
}
