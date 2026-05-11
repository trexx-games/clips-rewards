//! Conta de cada clipe (uma por criador + vídeo).

use anchor_lang::prelude::*;

#[derive(
    AnchorSerialize,
    AnchorDeserialize,
    Clone,
    Copy,
    PartialEq,
    Eq,
    InitSpace
)]
#[repr(u8)]
pub enum Platform {
    TikTok,
    Instagram,
}

#[derive(
    AnchorSerialize,
    AnchorDeserialize,
    Clone,
    Copy,
    PartialEq,
    Eq,
    InitSpace
)]
#[repr(u8)]
pub enum Originality {
    /// Fator 0.8 (800 base points)
    Repost,
    /// 1.0
    OwnEdit,
    /// 1.3
    Original,
}

impl Originality {
    pub fn factor_bp(&self) -> u64 {
        match self {
            Originality::Repost => 800,
            Originality::OwnEdit => 1_000,
            Originality::Original => 1_300,
        }
    }
}

#[account]
#[derive(InitSpace)]
pub struct Clip {
    pub creator: Pubkey,
    /// Campanha à qual este clipe pertence.
    pub campaign: Pubkey,
    #[max_len(64)]
    pub video_id: String,
    pub platform: Platform,
    pub total_views: u64,
    pub likes: u64,
    pub shares: u64,
    pub last_update: i64,
    pub total_rewarded: u64,
    pub views_at_last_reward: u64,
    pub originality: Originality,
    pub is_active: bool,
    pub bump: u8,
}
