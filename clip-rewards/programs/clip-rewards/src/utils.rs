//! Hash de payload oracle, parsing da instrução nativa Ed25519 e cálculo de recompensa (só inteiro).

use anchor_lang::prelude::*;
use anchor_lang::solana_program::hash::hash;

use crate::errors::ClipRewardsError;

/// Programa nativo de verificação Ed25519 da Solana.
pub fn ed25519_verify_program_id() -> Pubkey {
    use std::str::FromStr;
    Pubkey::from_str("Ed25519SigVerify111111111111111111111111111")
        .expect("ID do programa Ed25519 inválido")
}

/// SHA256(video_id UTF-8 || views LE || likes LE || shares LE || timestamp LE).
pub fn oracle_message_preimage_hash(
    video_id: &str,
    views: u64,
    likes: u64,
    shares: u64,
    timestamp: i64,
) -> [u8; 32] {
    let mut payload: Vec<u8> = Vec::new();
    payload.extend_from_slice(video_id.as_bytes());
    payload.extend_from_slice(&views.to_le_bytes());
    payload.extend_from_slice(&likes.to_le_bytes());
    payload.extend_from_slice(&shares.to_le_bytes());
    payload.extend_from_slice(&timestamp.to_le_bytes());
    hash(&payload).to_bytes()
}

/// Digest de 32 bytes que o oracle deve assinar (idêntico ao pré-image hash neste desenho).
pub fn oracle_signed_hash(
    video_id: &str,
    views: u64,
    likes: u64,
    shares: u64,
    timestamp: i64,
) -> [u8; 32] {
    oracle_message_preimage_hash(video_id, views, likes, shares, timestamp)
}

/// PDA seed derivada do video_id (32 bytes).
pub fn video_id_seed(video_id: &str) -> [u8; 32] {
    hash(video_id.as_bytes()).to_bytes()
}

const SIGNATURE_OFFSETS_START: usize = 2;
const PUBKEY_LEN: usize = 32;
const SIG_LEN: usize = 64;

/// Lê pubkey, assinatura e mensagem na instrução nativa Ed25519 (1 assinatura, offsets na própria ix).
pub fn parse_ed25519_instruction_data(data: &[u8]) -> Result<(Pubkey, Vec<u8>, [u8; 64])> {
    if data.len() < SIGNATURE_OFFSETS_START + 14 {
        return err!(ClipRewardsError::InvalidOracleSignature);
    }
    require!(data[0] >= 1, ClipRewardsError::InvalidOracleSignature);

    let o = SIGNATURE_OFFSETS_START;
    let read_u16 = |i: usize| u16::from_le_bytes([data[o + i * 2], data[o + i * 2 + 1]]);
    let signature_offset = read_u16(0);
    let signature_instruction_index = read_u16(1);
    let public_key_offset = read_u16(2);
    let public_key_instruction_index = read_u16(3);
    let message_data_offset = read_u16(4);
    let message_data_size = read_u16(5);
    let message_instruction_index = read_u16(6);

    require!(
        signature_instruction_index == u16::MAX
            && public_key_instruction_index == u16::MAX
            && message_instruction_index == u16::MAX,
        ClipRewardsError::InvalidOracleSignature
    );

    let pk_start = public_key_offset as usize;
    let pk_end = pk_start
        .checked_add(PUBKEY_LEN)
        .ok_or(error!(ClipRewardsError::MathError))?;
    require!(
        pk_end <= data.len(),
        ClipRewardsError::InvalidOracleSignature
    );
    let mut pk_arr = [0u8; 32];
    pk_arr.copy_from_slice(&data[pk_start..pk_end]);
    let pk = Pubkey::new_from_array(pk_arr);

    let sig_start = signature_offset as usize;
    let sig_end = sig_start
        .checked_add(SIG_LEN)
        .ok_or(error!(ClipRewardsError::MathError))?;
    require!(
        sig_end <= data.len(),
        ClipRewardsError::InvalidOracleSignature
    );
    let mut sig = [0u8; 64];
    sig.copy_from_slice(&data[sig_start..sig_end]);

    let msg_start = message_data_offset as usize;
    let msg_size = message_data_size as usize;
    let msg_end = msg_start
        .checked_add(msg_size)
        .ok_or(error!(ClipRewardsError::MathError))?;
    require!(
        msg_end <= data.len(),
        ClipRewardsError::InvalidOracleSignature
    );
    let msg = data[msg_start..msg_end].to_vec();

    Ok((pk, msg, sig))
}

/// Multiplier em escala 1e6 (0.5 = 500_000, 2.5 = 2_500_000).
pub fn engagement_multiplier_fp(total_views: u64, likes: u64, shares: u64) -> Result<u64> {
    if total_views == 0 {
        return Ok(1_000_000);
    }
    let tv = u128::from(total_views);
    let likes_s = u128::from(likes);
    let shares_s = u128::from(shares);

    let eng_num = likes_s
        .checked_add(
            shares_s
                .checked_mul(2)
                .ok_or(ClipRewardsError::MathError)?,
        )
        .ok_or(ClipRewardsError::MathError)?;

    let eng_score_fp = eng_num
        .checked_mul(1_000_000)
        .ok_or(ClipRewardsError::MathError)?
        .checked_div(tv)
        .ok_or(ClipRewardsError::MathError)?;

    let four_eng = eng_score_fp
        .checked_mul(4)
        .ok_or(ClipRewardsError::MathError)?;
    let half_fp = 500_000u128;

    let mut mult_fp = half_fp
        .checked_add(four_eng)
        .ok_or(ClipRewardsError::MathError)?;

    mult_fp = mult_fp.max(500_000);
    mult_fp = mult_fp.min(2_500_000);

    Ok(mult_fp as u64)
}

/// `reward = (delta/1000) * base_rate * multiplier * originality`
pub fn calculate_reward_amount(
    delta_views: u64,
    base_rate: u64,
    total_views: u64,
    likes: u64,
    shares: u64,
    originality_bp: u64,
) -> Result<u64> {
    require!(delta_views > 0, ClipRewardsError::ZeroReward);
    require!(base_rate > 0, ClipRewardsError::ZeroReward);

    let mult_fp = engagement_multiplier_fp(total_views, likes, shares)?;

    let num = u128::from(delta_views)
        .checked_mul(u128::from(base_rate))
        .ok_or(ClipRewardsError::MathError)?
        .checked_mul(u128::from(mult_fp))
        .ok_or(ClipRewardsError::MathError)?
        .checked_mul(u128::from(originality_bp))
        .ok_or(ClipRewardsError::MathError)?;

    let denom = u128::from(1000u64)
        .checked_mul(u128::from(1_000_000u64))
        .ok_or(ClipRewardsError::MathError)?
        .checked_mul(u128::from(1000u64))
        .ok_or(ClipRewardsError::MathError)?;

    let reward = num
        .checked_div(denom)
        .ok_or(ClipRewardsError::MathError)?;

    require!(reward <= u128::from(u64::MAX), ClipRewardsError::MathError);
    let reward_u64 = reward as u64;
    require!(reward_u64 > 0, ClipRewardsError::ZeroReward);
    Ok(reward_u64)
}

/// Divisão 85/10/5 com resto para o criador.
pub fn split_reward_three_ways(total: u64) -> Result<(u64, u64, u64)> {
    let creator = total
        .checked_mul(85)
        .ok_or(ClipRewardsError::MathError)?
        .checked_div(100)
        .ok_or(ClipRewardsError::MathError)?;
    let platform = total
        .checked_mul(10)
        .ok_or(ClipRewardsError::MathError)?
        .checked_div(100)
        .ok_or(ClipRewardsError::MathError)?;
    let treasury = total
        .checked_mul(5)
        .ok_or(ClipRewardsError::MathError)?
        .checked_div(100)
        .ok_or(ClipRewardsError::MathError)?;
    let sum = creator
        .checked_add(platform)
        .ok_or(ClipRewardsError::MathError)?
        .checked_add(treasury)
        .ok_or(ClipRewardsError::MathError)?;
    let remainder = total.checked_sub(sum).ok_or(ClipRewardsError::MathError)?;
    let creator_adj = creator
        .checked_add(remainder)
        .ok_or(ClipRewardsError::MathError)?;
    Ok((creator_adj, platform, treasury))
}
