/**
 * Cria e inicializa um PullFeed no Switchboard On-Demand (fila mainnet padrão).
 * Requer SOLANA_RPC_URL e ORACLE_PRIVATE_KEY (base58) no ambiente.
 */
import * as dotenv from "dotenv";
import * as sb from "@switchboard-xyz/on-demand";
import { OracleJob } from "@switchboard-xyz/common";
import bs58 from "bs58";
import { Connection, Keypair } from "@solana/web3.js";

dotenv.config();

async function main(): Promise<void> {
  const rpc = process.env.SOLANA_RPC_URL;
  const sk = process.env.ORACLE_PRIVATE_KEY;
  if (!rpc || !sk) {
    throw new Error("Defina SOLANA_RPC_URL e ORACLE_PRIVATE_KEY no .env");
  }

  const connection = new Connection(rpc, "confirmed");
  const payer = Keypair.fromSecretKey(bs58.decode(sk.trim()));
  const program = await sb.AnchorUtils.loadProgramFromConnection(connection);

  const job = OracleJob.fromYaml(`
tasks:
  - valueTask:
      value: 0
weight: 1
`);

  const feedName = process.env.SWITCHBOARD_FEED_NAME ?? "clip_views_oracle";

  const [pullFeed, vtx] = await sb.PullFeed.initTx(program, {
    name: feedName,
    queue: sb.ON_DEMAND_MAINNET_QUEUE,
    maxVariance: 1_000_000_000,
    minResponses: 1,
    minSampleSize: 1,
    maxStaleness: 1000,
    jobs: [job],
    payer: payer.publicKey,
  });

  vtx.sign([payer]);

  const sig = await connection.sendRawTransaction(vtx.serialize(), {
    skipPreflight: false,
    maxRetries: 3,
  });
  await connection.confirmTransaction(sig, "confirmed");

  console.log("[create-feed] PullFeed criado:");
  console.log("  Pubkey:", pullFeed.pubkey.toBase58());
  console.log("  Assinatura da txs:", sig);
  console.log("[create-feed] Defina SWITCHBOARD_FEED_PUBKEY=", pullFeed.pubkey.toBase58());
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
