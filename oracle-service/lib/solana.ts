import * as anchor from "@coral-xyz/anchor";
import type { Idl } from "@coral-xyz/anchor";
import { AnchorProvider, BN, Program } from "@coral-xyz/anchor";
import {
  Connection,
  Ed25519Program,
  Keypair,
  PublicKey,
  SYSVAR_INSTRUCTIONS_PUBKEY,
  Transaction,
  sendAndConfirmTransaction,
  type Commitment,
} from "@solana/web3.js";

import clipRewardsJson from "../idl/clip_rewards.json";

import { oracleSignedMessageDigest } from "./crypto";
import { ClipPlatform, type VideoStats } from "../switchboard/types";

interface ClipAccountAnchor {
  creator: PublicKey;
  videoId: string;
  platform: { tikTok?: Record<string, never> } | { instagram?: Record<string, never> };
  totalViews: BN;
  likes?: BN;
  shares?: BN;
}

export interface DecodedClipAccount {
  videoId: string;
  platform: ClipPlatform;
  totalViews: bigint;
}

/** IDL embutido (Gelato bundle / Node); `address` preenchido no `createClipRewardsProgram`. */
export function loadClipRewardsIdl(): Idl {
  return clipRewardsJson as unknown as Idl;
}

export function deriveConfigPda(programId: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([Buffer.from("config")], programId)[0];
}

function platformDiscriminant(
  platform: ClipAccountAnchor["platform"],
): ClipPlatform | null {
  if ("tikTok" in platform && platform.tikTok !== undefined) return ClipPlatform.TikTok;
  if ("instagram" in platform && platform.instagram !== undefined) return ClipPlatform.Instagram;
  return null;
}

/** Monta provider e programa Anchor para o oracle. */
export function createClipRewardsProgram(
  connection: Connection,
  oracle: Keypair,
  programId: PublicKey,
): Program {
  const wallet = new anchor.Wallet(oracle);
  const provider = new AnchorProvider(connection, wallet, {
    commitment: "confirmed" as Commitment,
    preflightCommitment: "confirmed",
  });

  const idl = loadClipRewardsIdl();
  const idlWithAddress = { ...idl, address: programId.toBase58() } as Idl;
  return new Program(idlWithAddress, programId, provider);
}

/** Lê conta `Clip`: `video_id` on-chain para APIs sociais e plataforma (u8 alinhado ao programa). */
export async function fetchDecodedClip(
  program: Program,
  clipPubkey: PublicKey,
): Promise<DecodedClipAccount> {
  const raw = await program.account.clip.fetch(clipPubkey);
  const acc = raw as unknown as ClipAccountAnchor;
  const p = platformDiscriminant(acc.platform);
  if (p === null) {
    throw new Error("Conta clip com `platform` desconhecida.");
  }

  return {
    videoId: acc.videoId,
    platform: p,
    totalViews: BigInt(acc.totalViews.toString()),
  };
}

/**
 * Envia `update_views`: ix 0 = Ed25519 (mensagem de 32 bytes = digest SHA-256 como no Rust);
 * ix 1 = programa clip_rewards com sysvar Instructions.
 *
 * Os bytes `signature` nos args são placeholder (o programa valida apenas a ix nativa no índice 0).
 */
export async function updateViews(
  stats: VideoStats,
  clipPubkey: PublicKey,
  connection: Connection,
  oracleKeypair: Keypair,
  programId: PublicKey,
): Promise<string> {
  const program = createClipRewardsProgram(connection, oracleKeypair, programId);
  const configAddr = deriveConfigPda(programId);

  const onChain = await fetchDecodedClip(program, clipPubkey);
  if (onChain.videoId !== stats.videoId) {
    throw new Error(`videoId divergente: on-chain '${onChain.videoId}' ≠ payload '${stats.videoId}'.`);
  }

  const messageDigest32 = oracleSignedMessageDigest(
    stats.videoId,
    stats.views,
    stats.likes,
    stats.shares,
    stats.timestamp,
  );

  const edIx = Ed25519Program.createInstructionWithPrivateKey({
    privateKey: oracleKeypair.secretKey,
    message: messageDigest32,
  });

  /** Placeholder obrigatório no layout Anchor; contração usa só Ed25519 nativa. */
  const sigPlaceholder64 = Buffer.alloc(64, 0);

  const anchorIx = await program.methods
    .updateViews(
      new BN(stats.views.toString()),
      new BN(stats.likes.toString()),
      new BN(stats.shares.toString()),
      Array.from(sigPlaceholder64.values()),
      new BN(stats.timestamp.toString()),
    )
    .accounts({
      oracle: oracleKeypair.publicKey,
      clip: clipPubkey,
      config: configAddr,
      instructions: SYSVAR_INSTRUCTIONS_PUBKEY,
    })
    .instruction();

  const tx = new Transaction().add(edIx, anchorIx);
  tx.feePayer = oracleKeypair.publicKey;

  return sendAndConfirmTransaction(connection, tx, [oracleKeypair], {
    commitment: "confirmed",
    preflightCommitment: "confirmed",
  });
}
