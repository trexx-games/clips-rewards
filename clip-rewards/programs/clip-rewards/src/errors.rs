use anchor_lang::prelude::*;

#[error_code]
pub enum ClipRewardsError {
    #[msg("Dados do oracle com timestamp fora da janela de 24h")]
    StaleOracleData,
    #[msg("Views enviadas são menores que o total armazenado")]
    ViewsDecreased,
    #[msg("Assinatura Ed25519 inválida ou não corresponde ao oracle")]
    InvalidOracleSignature,
    #[msg("Clipe inativo")]
    ClipInactive,
    #[msg("video_id excede 64 caracteres")]
    VideoIdTooLong,
    #[msg("Pool de recompensas sem saldo suficiente")]
    InsufficientPoolFunds,
    #[msg("Recompensa calculada igual a zero")]
    ZeroReward,
    #[msg("Conta ou signer não autorizado")]
    Unauthorized,
    #[msg("Config já inicializada")]
    AlreadyInitialized,
    #[msg("Overflow ou underflow aritmético")]
    MathError,
}
