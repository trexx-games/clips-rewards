/**
 * Tipos compartilhados entre APIs sociais, assinatura e publicação no Switchboard.
 */

/** Plataforma de origem do clipe (codificação u8 on-chain deve coincidir). */
export enum ClipPlatform {
  TikTok = 0,
  Instagram = 1,
}

/** Métricas agregadas retornadas pelo TikTok ou Instagram e usadas pelo oracle. */
export interface VideoStats {
  videoId: string;
  views: bigint;
  likes: bigint;
  shares: bigint;
  /** Unix segundos — anti-replay no contrato (máx. 24h). */
  timestamp: number;
}

/** Metadados para feeds Switchboard On-Demand (extensível). */
export interface SwitchboardFeedUpdateMeta {
  feedPubkey: string;
  views: bigint;
}
