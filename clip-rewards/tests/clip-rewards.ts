import type { Idl } from "@coral-xyz/anchor";
import * as anchor from "@coral-xyz/anchor";
import { BN, Program } from "@coral-xyz/anchor";
import {
  Ed25519Program,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SYSVAR_INSTRUCTIONS_PUBKEY,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountInstruction,
  createMint,
  getAccount,
  getAssociatedTokenAddress,
  mintTo,
} from "@solana/spl-token";
import * as assert from "assert";
import * as crypto from "crypto";
import * as nacl from "tweetnacl";

/** Deve coincidir com `declare_id!` no programa. */
const PROGRAM_ID = new PublicKey("Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS");

function disc8(preimage: string): number[] {
  return [...crypto.createHash("sha256").update(preimage).digest().subarray(0, 8)];
}

function leU64(n: bigint): Buffer {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(n);
  return b;
}

function leI64(n: bigint): Buffer {
  const b = Buffer.alloc(8);
  b.writeBigInt64LE(n);
  return b;
}

export function oracleMessageDigest(
  videoId: string,
  views: bigint,
  likes: bigint,
  shares: bigint,
  ts: bigint,
): Buffer {
  const preimage = Buffer.concat([
    Buffer.from(videoId, "utf8"),
    leU64(views),
    leU64(likes),
    leU64(shares),
    leI64(ts),
  ]);
  return crypto.createHash("sha256").update(preimage).digest();
}

function clipPda(creator: PublicKey, videoId: string): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("clip"), creator.toBuffer(), videoIdHash(videoId)],
    PROGRAM_ID,
  )[0];
}

function videoIdHash(videoId: string): Buffer {
  return crypto.createHash("sha256").update(Buffer.from(videoId, "utf8")).digest();
}

function buildClipRewardsIdl(): Idl {
  return {
    version: "0.1.0",
    name: "clip_rewards",
    instructions: [
      {
        name: "initialize",
        discriminator: disc8("global:initialize"),
        accounts: [
          { name: "authority", writable: true, signer: true },
          { name: "config", writable: true, signer: false },
          { name: "rewardMint", writable: false, signer: false },
          { name: "treasury", writable: false, signer: false },
          { name: "platformWallet", writable: false, signer: false },
          { name: "oracle", writable: false, signer: false },
          { name: "vaultAuthority", writable: false, signer: false },
          { name: "rewardVault", writable: true, signer: false },
          { name: "tokenProgram", writable: false, signer: false },
          { name: "associatedTokenProgram", writable: false, signer: false },
          { name: "systemProgram", writable: false, signer: false },
        ],
        args: [{ name: "baseRate", type: "u64" }],
      },
      {
        name: "registerClip",
        discriminator: disc8("global:register_clip"),
        accounts: [
          { name: "creator", writable: true, signer: true },
          { name: "clip", writable: true, signer: false },
          { name: "systemProgram", writable: false, signer: false },
        ],
        args: [
          { name: "videoId", type: "string" },
          { name: "platform", type: { defined: { name: "Platform" } } },
          { name: "originality", type: { defined: { name: "Originality" } } },
        ],
      },
      {
        name: "updateViews",
        discriminator: disc8("global:update_views"),
        accounts: [
          { name: "oracle", writable: true, signer: true },
          { name: "clip", writable: true, signer: false },
          { name: "config", writable: false, signer: false },
          { name: "instructions", writable: false, signer: false },
        ],
        args: [
          { name: "views", type: "u64" },
          { name: "likes", type: "u64" },
          { name: "shares", type: "u64" },
          { name: "signature", type: { array: ["u8", 64] } },
          { name: "timestamp", type: "i64" },
        ],
      },
      {
        name: "distributeReward",
        discriminator: disc8("global:distribute_reward"),
        accounts: [
          { name: "clip", writable: true, signer: false },
          { name: "config", writable: true, signer: false },
          { name: "rewardVault", writable: true, signer: false },
          { name: "vaultAuthority", writable: false, signer: false },
          { name: "creatorAta", writable: true, signer: false },
          { name: "platformAta", writable: true, signer: false },
          { name: "treasuryAta", writable: true, signer: false },
          { name: "tokenProgram", writable: false, signer: false },
        ],
        args: [],
      },
      {
        name: "setClipActive",
        discriminator: disc8("global:set_clip_active"),
        accounts: [
          { name: "authority", writable: false, signer: true },
          { name: "clip", writable: true, signer: false },
          { name: "config", writable: false, signer: false },
        ],
        args: [{ name: "active", type: "bool" }],
      },
    ],
    accounts: [
      { name: "Config", discriminator: disc8("account:Config") },
      { name: "Clip", discriminator: disc8("account:Clip") },
    ],
    types: [
      {
        name: "Platform",
        type: {
          kind: "enum",
          variants: [{ name: "tikTok" }, { name: "instagram" }],
        },
      },
      {
        name: "Originality",
        type: {
          kind: "enum",
          variants: [{ name: "repost" }, { name: "ownEdit" }, { name: "original" }],
        },
      },
      {
        name: "Config",
        type: {
          kind: "struct",
          fields: [
            { name: "authority", type: "pubkey" },
            { name: "oraclePubkey", type: "pubkey" },
            { name: "rewardMint", type: "pubkey" },
            { name: "treasury", type: "pubkey" },
            { name: "platformWallet", type: "pubkey" },
            { name: "rewardVault", type: "pubkey" },
            { name: "baseRate", type: "u64" },
            { name: "totalDistributed", type: "u64" },
            { name: "bump", type: "u8" },
            { name: "vaultBump", type: "u8" },
          ],
        },
      },
      {
        name: "Clip",
        type: {
          kind: "struct",
          fields: [
            { name: "creator", type: "pubkey" },
            { name: "videoId", type: "string" },
            { name: "platform", type: { defined: { name: "Platform" } } },
            { name: "totalViews", type: "u64" },
            { name: "likes", type: "u64" },
            { name: "shares", type: "u64" },
            { name: "lastUpdate", type: "i64" },
            { name: "totalRewarded", type: "u64" },
            { name: "viewsAtLastReward", type: "u64" },
            { name: "originality", type: { defined: { name: "Originality" } } },
            { name: "isActive", type: "bool" },
            { name: "bump", type: "u8" },
          ],
        },
      },
    ],
    errors: [
      { code: 6000, name: "StaleOracleData", msg: "" },
      { code: 6001, name: "ViewsDecreased", msg: "" },
      { code: 6002, name: "InvalidOracleSignature", msg: "" },
      { code: 6003, name: "ClipInactive", msg: "" },
      { code: 6004, name: "VideoIdTooLong", msg: "" },
      { code: 6005, name: "InsufficientPoolFunds", msg: "" },
      { code: 6006, name: "ZeroReward", msg: "" },
      { code: 6007, name: "Unauthorized", msg: "" },
      { code: 6008, name: "AlreadyInitialized", msg: "" },
      { code: 6009, name: "MathError", msg: "" },
    ],
    metadata: {
      address: PROGRAM_ID.toBase58(),
    },
  } as unknown as Idl;
}

async function airdrop(conn: anchor.web3.Connection, pk: PublicKey, lamports: number) {
  const sig = await conn.requestAirdrop(pk, lamports);
  const latest = await conn.getLatestBlockhash();
  await conn.confirmTransaction({ signature: sig, ...latest }, "confirmed");
}

describe("clip-rewards", () => {
  const provider = anchor.AnchorProvider.local();
  anchor.setProvider(provider);

  const program = new Program(buildClipRewardsIdl(), PROGRAM_ID, provider);
  const authority = (provider.wallet as anchor.Wallet).payer;

  const oracle = Keypair.generate();
  const treasury = Keypair.generate();
  const platformWallet = Keypair.generate();

  let mint: PublicKey;
  let configPda: PublicKey;
  let vaultAuth: PublicKey;
  let rewardVaultAta: PublicKey;

  const baseRate = new BN(5);

  before(async () => {
    await airdrop(provider.connection, authority.publicKey, 10 * LAMPORTS_PER_SOL);

    [configPda] = PublicKey.findProgramAddressSync([Buffer.from("config")], PROGRAM_ID);
    [vaultAuth] = PublicKey.findProgramAddressSync([Buffer.from("vault")], PROGRAM_ID);

    mint = await createMint(
      provider.connection,
      authority,
      authority.publicKey,
      null,
      9,
      undefined,
      undefined,
      TOKEN_PROGRAM_ID,
    );

    rewardVaultAta = await getAssociatedTokenAddress(mint, vaultAuth, true);

    await program.methods
      .initialize(baseRate)
      .accounts({
        authority: authority.publicKey,
        config: configPda,
        rewardMint: mint,
        treasury: treasury.publicKey,
        platformWallet: platformWallet.publicKey,
        oracle: oracle.publicKey,
        vaultAuthority: vaultAuth,
        rewardVault: rewardVaultAta,
        tokenProgram: TOKEN_PROGRAM_ID,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
  });

  it("register_clip — TikTok e Instagram", async () => {
    const creator = Keypair.generate();
    await airdrop(provider.connection, creator.publicKey, 2 * LAMPORTS_PER_SOL);
    const vidTt = "tt-001";
    const vidIg = "ig-001";
    const pdaTt = clipPda(creator.publicKey, vidTt);
    const pdaIg = clipPda(creator.publicKey, vidIg);

    await program.methods
      .registerClip(vidTt, { tikTok: {} }, { ownEdit: {} })
      .accounts({
        creator: creator.publicKey,
        clip: pdaTt,
        systemProgram: SystemProgram.programId,
      })
      .signers([creator])
      .rpc();

    await program.methods
      .registerClip(vidIg, { instagram: {} }, { original: {} })
      .accounts({
        creator: creator.publicKey,
        clip: pdaIg,
        systemProgram: SystemProgram.programId,
      })
      .signers([creator])
      .rpc();

    const c1 = await program.account.clip.fetch(pdaTt);
    const c2 = await program.account.clip.fetch(pdaIg);
    assert.strictEqual(c1.videoId, vidTt);
    assert.strictEqual(c2.videoId, vidIg);
  });

  async function sendUpdateViews(
    clipPk: PublicKey,
    views: BN,
    likes: BN,
    shares: BN,
    ts: BN,
    oracleKp: Keypair,
    bogusSig?: Buffer,
  ) {
    const clipAcct = await program.account.clip.fetch(clipPk);
    const digest = oracleMessageDigest(
      String(clipAcct.videoId),
      BigInt(views.toString()),
      BigInt(likes.toString()),
      BigInt(shares.toString()),
      BigInt(ts.toString()),
    );
    const sig = bogusSig ?? Buffer.from(nacl.sign.detached(digest, oracleKp.secretKey));
    const edIx = Ed25519Program.createInstructionWithPublicKey({
      publicKey: oracleKp.publicKey.toBytes(),
      message: digest,
      signature: sig,
    });
    const sigBuf = Buffer.alloc(64);
    const inner = await program.methods
      .updateViews(views, likes, shares, [...sigBuf] as any, ts)
      .accounts({
        oracle: oracleKp.publicKey,
        clip: clipPk,
        config: configPda,
        instructions: SYSVAR_INSTRUCTIONS_PUBKEY,
      })
      .instruction();
    const tx = new Transaction().add(edIx, inner);
    await provider.sendAndConfirm(tx, [oracleKp], { commitment: "confirmed" });
  }

  it("update_views — dados e assinatura válidos", async () => {
    const creator = Keypair.generate();
    await airdrop(provider.connection, creator.publicKey, 2 * LAMPORTS_PER_SOL);
    const vid = "live-001";
    const clipPk = clipPda(creator.publicKey, vid);
    await program.methods
      .registerClip(vid, { tikTok: {} }, { ownEdit: {} })
      .accounts({
        creator: creator.publicKey,
        clip: clipPk,
        systemProgram: SystemProgram.programId,
      })
      .signers([creator])
      .rpc();

    const ts = new BN(Math.floor(Date.now() / 1000));
    await sendUpdateViews(clipPk, new BN(10_000), new BN(100), new BN(20), ts, oracle);

    const c = await program.account.clip.fetch(clipPk);
    assert.strictEqual(new BN((c as any).totalViews).toNumber(), 10_000);
  });

  it("update_views — rejeita timestamp > 24h", async () => {
    const creator = Keypair.generate();
    await airdrop(provider.connection, creator.publicKey, 2 * LAMPORTS_PER_SOL);
    const vid = "stale-001";
    const clipPk = clipPda(creator.publicKey, vid);
    await program.methods
      .registerClip(vid, { tikTok: {} }, { ownEdit: {} })
      .accounts({
        creator: creator.publicKey,
        clip: clipPk,
        systemProgram: SystemProgram.programId,
      })
      .signers([creator])
      .rpc();

    const ancient = new BN(Math.floor(Date.now() / 1000) - 120_000);
    try {
      await sendUpdateViews(clipPk, new BN(100), new BN(1), new BN(0), ancient, oracle);
      assert.fail("deveria falhar");
    } catch (e: any) {
      const msg = e.error?.errorMessage ?? e.message ?? "";
      assert.ok(String(msg).includes("Stale") || e.error?.errorCode?.code === "StaleOracleData");
    }
  });

  it("update_views — rejeita queda de views", async () => {
    const creator = Keypair.generate();
    await airdrop(provider.connection, creator.publicKey, 2 * LAMPORTS_PER_SOL);
    const vid = "views-down-1";
    const clipPk = clipPda(creator.publicKey, vid);
    await program.methods
      .registerClip(vid, { tikTok: {} }, { ownEdit: {} })
      .accounts({
        creator: creator.publicKey,
        clip: clipPk,
        systemProgram: SystemProgram.programId,
      })
      .signers([creator])
      .rpc();

    const ts = new BN(Math.floor(Date.now() / 1000));
    await sendUpdateViews(clipPk, new BN(5000), new BN(0), new BN(0), ts, oracle);
    try {
      await sendUpdateViews(clipPk, new BN(4000), new BN(0), new BN(0), ts, oracle);
      assert.fail("deveria falhar");
    } catch (e: any) {
      const msg = e.error?.errorMessage ?? e.message ?? "";
      assert.ok(String(msg).includes("Views") || e.error?.errorCode?.code === "ViewsDecreased");
    }
  });

  it("update_views — assinatura com chave errada", async () => {
    const creator = Keypair.generate();
    const wrong = Keypair.generate();
    await airdrop(provider.connection, creator.publicKey, 2 * LAMPORTS_PER_SOL);
    const vid = "bad-sig-1";
    const clipPk = clipPda(creator.publicKey, vid);
    await program.methods
      .registerClip(vid, { tikTok: {} }, { ownEdit: {} })
      .accounts({
        creator: creator.publicKey,
        clip: clipPk,
        systemProgram: SystemProgram.programId,
      })
      .signers([creator])
      .rpc();

    const ts = new BN(Math.floor(Date.now() / 1000));
    const clipAcct = await program.account.clip.fetch(clipPk);
    const digest = oracleMessageDigest(
      String(clipAcct.videoId),
      300n,
      0n,
      0n,
      BigInt(ts.toString()),
    );
    const badSig = Buffer.from(nacl.sign.detached(digest, wrong.secretKey));
    try {
      await sendUpdateViews(clipPk, new BN(300), new BN(0), new BN(0), ts, oracle, badSig);
      assert.fail("deveria falhar");
    } catch (e: any) {
      const msg = e.error?.errorMessage ?? e.message ?? "";
      assert.ok(
        String(msg).includes("Signature") || e.error?.errorCode?.code === "InvalidOracleSignature",
      );
    }
  });

  it("distribute_reward — 85% criador, 10% plataforma; rejeita reward zero", async () => {
    const creator = Keypair.generate();
    await airdrop(provider.connection, creator.publicKey, 2 * LAMPORTS_PER_SOL);
    const vid = "pay-001";
    const clipPk = clipPda(creator.publicKey, vid);

    await program.methods
      .registerClip(vid, { tikTok: {} }, { ownEdit: {} })
      .accounts({
        creator: creator.publicKey,
        clip: clipPk,
        systemProgram: SystemProgram.programId,
      })
      .signers([creator])
      .rpc();

    const ts = new BN(Math.floor(Date.now() / 1000));
    await sendUpdateViews(clipPk, new BN(10_000), new BN(0), new BN(0), ts, oracle);

    const creatorAta = await getAssociatedTokenAddress(mint, creator.publicKey);
    const platAta = await getAssociatedTokenAddress(mint, platformWallet.publicKey);
    const treasAta = await getAssociatedTokenAddress(mint, treasury.publicKey);

    const ix1 = createAssociatedTokenAccountInstruction(
      authority.publicKey,
      creatorAta,
      creator.publicKey,
      mint,
    );
    const ix2 = createAssociatedTokenAccountInstruction(
      authority.publicKey,
      platAta,
      platformWallet.publicKey,
      mint,
    );
    const ix3 = createAssociatedTokenAccountInstruction(
      authority.publicKey,
      treasAta,
      treasury.publicKey,
      mint,
    );
    await provider.sendAndConfirm(new Transaction().add(ix1, ix2, ix3), [authority]);

    const poolFunding = BigInt(100) * BigInt(1e9);
    await mintTo(
      provider.connection,
      authority,
      mint,
      rewardVaultAta,
      authority,
      poolFunding,
      [],
      undefined,
      TOKEN_PROGRAM_ID,
    );

    const vaultBefore = BigInt((await getAccount(provider.connection, rewardVaultAta)).amount);
    const cBefore = BigInt((await getAccount(provider.connection, creatorAta)).amount);
    const pBefore = BigInt((await getAccount(provider.connection, platAta)).amount);
    const tBefore = BigInt((await getAccount(provider.connection, treasAta)).amount);

    await program.methods
      .distributeReward()
      .accounts({
        clip: clipPk,
        config: configPda,
        rewardVault: rewardVaultAta,
        vaultAuthority: vaultAuth,
        creatorAta,
        platformAta: platAta,
        treasuryAta: treasAta,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .rpc();

    const cAfter = BigInt((await getAccount(provider.connection, creatorAta)).amount);
    const pAfter = BigInt((await getAccount(provider.connection, platAta)).amount);
    const tAfter = BigInt((await getAccount(provider.connection, treasAta)).amount);
    const vaultAfter = BigInt((await getAccount(provider.connection, rewardVaultAta)).amount);

    const toCreator = cAfter - cBefore;
    const toPlat = pAfter - pBefore;
    const toTreasury = tAfter - tBefore;
    const spent = vaultBefore - vaultAfter;

    const shareCreator = Number(toCreator) / Number(spent);
    const sharePlat = Number(toPlat) / Number(spent);
    const shareTreasury = Number(toTreasury) / Number(spent);
    assert.ok(shareCreator >= 0.84 && shareCreator <= 0.86, `criador ~85% got ${shareCreator}`);
    assert.ok(sharePlat >= 0.09 && sharePlat <= 0.11, `plataforma ~10% got ${sharePlat}`);
    assert.ok(shareTreasury >= 0.04 && shareTreasury <= 0.06, `tesouro ~5% got ${shareTreasury}`);

    try {
      await program.methods
        .distributeReward()
        .accounts({
          clip: clipPk,
          config: configPda,
          rewardVault: rewardVaultAta,
          vaultAuthority: vaultAuth,
          creatorAta,
          platformAta: platAta,
          treasuryAta: treasAta,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .rpc();
      assert.fail("segunda distribuição sem novas views deveria falhar");
    } catch (e: any) {
      const name = e.error?.errorCode?.code;
      assert.ok(name === "ZeroReward" || String(e.message).includes("Zero"));
    }
  });

  it("admin desativa clipe → update_views rejeita", async () => {
    const creator = Keypair.generate();
    await airdrop(provider.connection, creator.publicKey, 2 * LAMPORTS_PER_SOL);
    const vid = "inactive-1";
    const clipPk = clipPda(creator.publicKey, vid);

    await program.methods
      .registerClip(vid, { tikTok: {} }, { ownEdit: {} })
      .accounts({
        creator: creator.publicKey,
        clip: clipPk,
        systemProgram: SystemProgram.programId,
      })
      .signers([creator])
      .rpc();

    await program.methods
      .setClipActive(false)
      .accounts({
        authority: authority.publicKey,
        clip: clipPk,
        config: configPda,
      })
      .rpc();

    const ts = new BN(Math.floor(Date.now() / 1000));
    try {
      await sendUpdateViews(clipPk, new BN(999), new BN(0), new BN(0), ts, oracle);
      assert.fail("deveria falhar");
    } catch (e: any) {
      assert.ok(
        e.error?.errorCode?.code === "ClipInactive" ||
          String(e.error?.errorMessage ?? e.message).includes("inativo"),
      );
    }
  });
});
