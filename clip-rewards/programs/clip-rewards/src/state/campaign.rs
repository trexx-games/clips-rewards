use anchor_lang::prelude::*;

#[account]
#[derive(InitSpace)]
pub struct Campaign {
    /// Quem criou a campanha (marca/anunciante).
    pub authority: Pubkey,
    /// Mint do token de recompensa desta campanha.
    pub reward_mint: Pubkey,
    /// ATA do pool de tokens (owner = PDA `cvault`).
    pub reward_vault: Pubkey,
    /// Tokens por unidade de views (mesmo conceito do Config.base_rate global).
    pub base_rate: u64,
    /// Total distribuído nesta campanha (contagem acumulada).
    pub total_distributed: u64,
    /// Campanha aceitando novos clipes e distribuindo recompensas.
    pub is_active: bool,
    /// Nome exibido na UI (máx. 64 chars).
    #[max_len(64)]
    pub title: String,
    /// Bump do PDA Campaign.
    pub bump: u8,
    /// Bump do PDA vault authority (`cvault`).
    pub vault_bump: u8,
}
