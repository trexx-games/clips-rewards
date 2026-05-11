/**
 * Script: faz build/upload da Web3 Function e (opcionalmente) cria task no Gelato Automate
 * com agendamento diário (meia-noite UTC) via `@gelatonetwork/automate-sdk`.
 */
import * as dotenv from "dotenv";
import { Web3FunctionBuilder } from "@gelatonetwork/web3-functions-sdk/builder";
import { AutomateSDK, TriggerType, Web3Function } from "@gelatonetwork/automate-sdk";
import { ethers } from "ethers";

dotenv.config();

async function main(): Promise<void> {
  const gelatoApiKey = process.env.GELATO_API_KEY;
  if (!gelatoApiKey) {
    console.warn(
      "[deploy-gelato] GELATO_API_KEY ausente — o upload ainda pode funcionar se o SDK usar IPFS anônimo/autenticação alterna.",
    );
  }

  const entryPath = `${process.cwd()}/gelato-function/index.ts`;
  console.log("[deploy-gelato] Empacotando e enviando Web3 Function:", entryPath);

  const cid = await Web3FunctionBuilder.deploy(entryPath);
  console.log("[deploy-gelato] Web3 Function CID (IPFS):", cid);

  const ethRpc = process.env.ETH_RPC_URL;
  const deployerPk = process.env.DEPLOYER_PRIVATE_KEY;
  const chainIdRaw = process.env.AUTOMATE_CHAIN_ID;

  if (!ethRpc || !deployerPk || !chainIdRaw) {
    console.log(
      "[deploy-gelato] Defina ETH_RPC_URL, DEPLOYER_PRIVATE_KEY e AUTOMATE_CHAIN_ID para criar a task on-chain. " +
        "Registre o CID acima no dashboard Gelato com cron `0 0 * * *` e secrets (TIKTOK_TOKEN, INSTAGRAM_TOKEN, ORACLE_PRIVATE_KEY, PROGRAM_ID, SOLANA_RPC_URL, SWITCHBOARD_FEED_PUBKEY).",
    );
    return;
  }

  const chainId = Number(chainIdRaw);
  const provider = new ethers.providers.JsonRpcProvider(ethRpc);
  const signer = new ethers.Wallet(deployerPk, provider);

  const sdk = await AutomateSDK.create(chainId, signer);

  const clipPubkeys = process.env.CLIP_PUBKEYS_LIST?.split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!clipPubkeys?.length) {
    console.warn("[deploy-gelato] CLIP_PUBKEYS_LIST vazio — task criada com clip_pubkeys vazio no schema.");
  }

  const taskRes = await sdk.createBatchExecTask(
    {
      name: process.env.GELATO_TASK_NAME ?? "clip-rewards-oracle",
      singleExec: false,
      trigger: {
        type: TriggerType.CRON,
        cron: "0 0 * * *",
      },
      web3FunctionHash: cid,
      web3FunctionArgs: clipPubkeys?.length ? { clip_pubkeys: clipPubkeys } : { clip_pubkeys: [] },
    },
    undefined,
    gelatoApiKey,
  );

  console.log("[deploy-gelato] Transação de criação de task preparada/enviada.");
  if (taskRes.taskId) {
    console.log("[deploy-gelato] taskId (quando exposto pelo SDK):", taskRes.taskId);
  } else {
    console.log("[deploy-gelato] Envie `taskRes.tx` com seu signer e obtenha o taskId nos logs/eventos do Automate.");
  }

  if (taskRes.taskId) {
    const w3f = new Web3Function(chainId, signer);
    await w3f.secrets.set(
      {
        TIKTOK_TOKEN: process.env.TIKTOK_TOKEN ?? "",
        INSTAGRAM_TOKEN: process.env.INSTAGRAM_TOKEN ?? "",
        ORACLE_PRIVATE_KEY: process.env.ORACLE_PRIVATE_KEY ?? "",
        PROGRAM_ID: process.env.PROGRAM_ID ?? "",
        SOLANA_RPC_URL: process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com",
        SWITCHBOARD_FEED_PUBKEY: process.env.SWITCHBOARD_FEED_PUBKEY ?? "",
      },
      taskRes.taskId,
      gelatoApiKey,
    );
    console.log("[deploy-gelato] Secrets associados à task (via SDK Web3Function).");
  } else {
    console.log("[deploy-gelato] Associe os secrets manualmente no dashboard após obter o taskId.");
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
