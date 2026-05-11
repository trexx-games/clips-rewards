/**
 * Script de inicialização para devnet (hackathon).
 * Cria mint TREXX, gera keypair do oracle, chama initialize on-chain.
 *
 * Uso: npx ts-node --compiler-options '{"module":"commonjs"}' scripts/initialize.ts
 */
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  clusterApiUrl,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createMint,
  getAssociatedTokenAddress,
} from "@solana/spl-token";
import * as fs from "fs";
import * as path from "path";
import bs58 from "bs58";

const PROGRAM_ID = new PublicKey("BZRjXVRZrpz9M68cwrkxyFnLd1WcZNoQUEA8DwkFEEZm");
const DECIMALS = 9;
// 5 tokens por 1000 views (base_rate em lamports do token, ajuste conforme design)
const BASE_RATE = BigInt(5_000_000_000);

// Discriminador de `initialize` extraído do IDL: sha256("global:initialize")[0..8]
const INITIALIZE_DISCRIMINATOR = Buffer.from([175, 175, 109, 31, 13, 152, 155, 237]);

function encodeU64LE(value: bigint): Buffer {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64LE(value);
  return buf;
}

function buildInitializeData(baseRate: bigint): Buffer {
  return Buffer.concat([INITIALIZE_DISCRIMINATOR, encodeU64LE(baseRate)]);
}

async function main() {
  // ── Carteira autoridade (id.json) ───────────────────────────────────────────
  const walletPath = path.join(process.env.HOME!, ".config/solana/id.json");
  const authorityKp = Keypair.fromSecretKey(
    Buffer.from(JSON.parse(fs.readFileSync(walletPath, "utf-8"))),
  );
  console.log("Authority:", authorityKp.publicKey.toBase58());

  // ── Conexão devnet ───────────────────────────────────────────────────────────
  const connection = new Connection(clusterApiUrl("devnet"), "confirmed");
  const balance = await connection.getBalance(authorityKp.publicKey);
  console.log(`Saldo: ${(balance / 1e9).toFixed(4)} SOL\n`);

  // ── PDAs ─────────────────────────────────────────────────────────────────────
  const [configPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("config")],
    PROGRAM_ID,
  );
  const [vaultAuth] = PublicKey.findProgramAddressSync(
    [Buffer.from("vault")],
    PROGRAM_ID,
  );
  console.log("Config PDA      :", configPda.toBase58());
  console.log("Vault Auth PDA  :", vaultAuth.toBase58());

  // ── Verificar se já foi inicializado ─────────────────────────────────────────
  const configInfo = await connection.getAccountInfo(configPda);
  if (configInfo !== null) {
    console.log("\n⚠️  Programa já foi inicializado! Config PDA já existe.");
    process.exit(0);
  }

  // ── 1. Criar mint SPL TREXX ──────────────────────────────────────────────────
  console.log("\n[1/3] Criando mint SPL TREXX...");
  const mint = await createMint(
    connection,
    authorityKp,
    authorityKp.publicKey, // mint authority
    authorityKp.publicKey, // freeze authority
    DECIMALS,
    undefined,
    undefined,
    TOKEN_PROGRAM_ID,
  );
  console.log("Mint:", mint.toBase58());

  // ── 2. Gerar keypair do oracle ───────────────────────────────────────────────
  console.log("\n[2/3] Gerando keypair do oracle...");
  const oracleKp = Keypair.generate();
  const oraclePrivKeyB58 = bs58.encode(oracleKp.secretKey);
  console.log("Oracle pubkey:", oracleKp.publicKey.toBase58());

  const oracleKeyPath = path.join(__dirname, "..", "oracle-keypair.json");
  fs.writeFileSync(oracleKeyPath, JSON.stringify(Array.from(oracleKp.secretKey)));
  console.log("Oracle keypair salvo em:", oracleKeyPath);

  // ── 3. Inicializar programa (transação manual) ───────────────────────────────
  console.log("\n[3/3] Chamando initialize...");
  const rewardVaultAta = await getAssociatedTokenAddress(mint, vaultAuth, true);

  // Accounts na mesma ordem que a instrução Anchor (initialize.rs)
  const keys = [
    { pubkey: authorityKp.publicKey,       isSigner: true,  isWritable: true  }, // authority
    { pubkey: configPda,                   isSigner: false, isWritable: true  }, // config
    { pubkey: mint,                        isSigner: false, isWritable: false }, // reward_mint
    { pubkey: authorityKp.publicKey,       isSigner: false, isWritable: false }, // treasury  (authority)
    { pubkey: authorityKp.publicKey,       isSigner: false, isWritable: false }, // platform_wallet (authority)
    { pubkey: oracleKp.publicKey,          isSigner: false, isWritable: false }, // oracle
    { pubkey: vaultAuth,                   isSigner: false, isWritable: false }, // vault_authority
    { pubkey: rewardVaultAta,              isSigner: false, isWritable: true  }, // reward_vault
    { pubkey: TOKEN_PROGRAM_ID,            isSigner: false, isWritable: false }, // token_program
    { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false }, // associated_token_program
    { pubkey: SystemProgram.programId,     isSigner: false, isWritable: false }, // system_program
  ];

  const ix = new TransactionInstruction({
    programId: PROGRAM_ID,
    keys,
    data: buildInitializeData(BASE_RATE),
  });

  const tx = new Transaction().add(ix);
  const sig = await sendAndConfirmTransaction(connection, tx, [authorityKp], {
    commitment: "confirmed",
  });

  console.log("✅ Inicializado! Tx:", sig);

  // ── Resumo ───────────────────────────────────────────────────────────────────
  const bar = "═".repeat(57);
  console.log(`\n${bar}`);
  console.log("RESUMO — copie estes valores para os .env");
  console.log(bar);
  console.log(`PROGRAM_ID              = ${PROGRAM_ID.toBase58()}`);
  console.log(`NEXT_PUBLIC_PROGRAM_ID  = ${PROGRAM_ID.toBase58()}`);
  console.log(`NEXT_PUBLIC_REWARD_MINT = ${mint.toBase58()}`);
  console.log(`ORACLE_PRIVATE_KEY      = ${oraclePrivKeyB58}`);
  console.log(`ORACLE_PUBKEY           = ${oracleKp.publicKey.toBase58()}`);
  console.log(`REWARD_VAULT_ATA        = ${rewardVaultAta.toBase58()}`);
  console.log(bar);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
