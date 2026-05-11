//! Inicializa `Config` e cria o ATA do pool de recompensas (owner = PDA `vault`).

use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::errors::ClipRewardsError;
use crate::state::Config;

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = 8 + Config::INIT_SPACE,
        seeds = [b"config"],
        bump
    )]
    pub config: Account<'info, Config>,
    pub reward_mint: Account<'info, Mint>,
    /// CHECK: recebe 5% de cada distribuição
    pub treasury: UncheckedAccount<'info>,
    /// CHECK: recebe 10%
    pub platform_wallet: UncheckedAccount<'info>,
    /// CHECK: chave pública do oracle off-chain
    pub oracle: UncheckedAccount<'info>,
    #[account(seeds = [b"vault"], bump)]
    /// CHECK: autoridade do ATA de pool (PDA sem dados).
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

pub fn handle_initialize(ctx: Context<Initialize>, base_rate: u64) -> Result<()> {
    let cfg = &mut ctx.accounts.config;
    require!(base_rate > 0, ClipRewardsError::Unauthorized);

    cfg.authority = ctx.accounts.authority.key();
    cfg.oracle_pubkey = ctx.accounts.oracle.key();
    cfg.reward_mint = ctx.accounts.reward_mint.key();
    cfg.treasury = ctx.accounts.treasury.key();
    cfg.platform_wallet = ctx.accounts.platform_wallet.key();
    cfg.reward_vault = ctx.accounts.reward_vault.key();
    cfg.base_rate = base_rate;
    cfg.total_distributed = 0;
    cfg.bump = ctx.bumps.config;
    cfg.vault_bump = ctx.bumps.vault_authority;

    Ok(())
}
