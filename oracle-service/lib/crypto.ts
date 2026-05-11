import { createHash } from "crypto";
import type { Keypair } from "@solana/web3.js";

import type { VideoStats } from "../switchboard/types";

/**
 * SHA256(video_id UTF-8 || views LE || likes LE || shares LE || timestamp LE).
 * Igual a `oracle_message_preimage_hash` / `oracle_signed_hash` no programa Anchor.
 */
export function oracleSignedMessageDigest(
  videoId: string,
  views: bigint,
  likes: bigint,
  shares: bigint,
  timestamp: number | bigint,
): Uint8Array {
  const vid = Buffer.from(videoId, "utf8");

  function u64Buf(n: bigint): Buffer {
    const bn = BigInt.asUintN(64, n);
    const b = Buffer.allocUnsafe(8);
    b.writeBigUInt64LE(bn, 0);
    return b;
  }

  const ts = typeof timestamp === "bigint" ? timestamp : BigInt(Math.trunc(Number(timestamp)));
  const tsBuf = Buffer.allocUnsafe(8);
  tsBuf.writeBigInt64LE(BigInt.asIntN(64, ts), 0);

  const preimage = Buffer.concat([
    vid,
    u64Buf(views),
    u64Buf(likes),
    u64Buf(shares),
    tsBuf,
  ]);

  return new Uint8Array(createHash("sha256").update(preimage).digest());
}

/** Payload numérico + digest de 32 bytes usado tanto off-chain quanto ao montar Ed25519 (ix 0). */
export interface OracleSignedStats {
  payload: VideoStats;
  oraclePubkey: string;
  messageDigest: Uint8Array;
}

/** Prepara dados alinhados ao contrato antes de montar transação (`update_views`). */
export function prepareOracleStats(payload: VideoStats, keypair: Keypair): OracleSignedStats {
  const normalized: VideoStats = {
    ...payload,
    views: payload.views,
    likes: payload.likes,
    shares: payload.shares,
  };

  const messageDigest = oracleSignedMessageDigest(
    normalized.videoId,
    normalized.views,
    normalized.likes,
    normalized.shares,
    normalized.timestamp,
  );

  return {
    payload: normalized,
    oraclePubkey: keypair.publicKey.toBase58(),
    messageDigest,
  };
}
