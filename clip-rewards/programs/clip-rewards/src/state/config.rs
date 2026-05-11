//! Conta global do programa (singleton).

use anchor_lang::prelude::*;

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub authority: Pubkey,
    pub oracle_pubkey: Pubkey,
    pub reward_mint: Pubkey,
    pub treasury: Pubkey,
    pub platform_wallet: Pubkey,
    /// Conta de token SPL que detém o pool de recompensas (ATA do PDA vault).
    pub reward_vault: Pubkey,
    pub base_rate: u64,
    pub total_distributed: u64,
    pub bump: u8,
    pub vault_bump: u8,
}
