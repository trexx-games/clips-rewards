import { Web3Function } from "@gelatonetwork/web3-functions-sdk";
import { Keypair, PublicKey, Connection } from "@solana/web3.js";
import bs58 from "bs58";

import { fetchMediaStats } from "../lib/instagram";
import { fetchVideoStats } from "../lib/tiktok";
import { updateViews, createClipRewardsProgram, fetchDecodedClip } from "../lib/solana";
import { configureOracleConnection, publishToFeed } from "../switchboard/feed";
import { ClipPlatform } from "../switchboard/types";

Web3Function.onRun(async (context) => {
  try {
    const tiktokToken = await context.secrets.get("TIKTOK_TOKEN");
    const instagramToken = await context.secrets.get("INSTAGRAM_TOKEN");
    const oracleSk = await context.secrets.get("ORACLE_PRIVATE_KEY");
    const programIdStr = await context.secrets.get("PROGRAM_ID");
    const rpcUrl = (await context.secrets.get("SOLANA_RPC_URL")) ?? "https://api.mainnet-beta.solana.com";
    const feedPkStr = await context.secrets.get("SWITCHBOARD_FEED_PUBKEY");

    if (!oracleSk || !programIdStr) {
      console.error("[Oracle] Secrets obrigatórios ausentes: ORACLE_PRIVATE_KEY ou PROGRAM_ID.");
      return { canExec: false, message: "Secrets incompletos." };
    }

    const clipPubkeys = context.userArgs.clip_pubkeys;
    if (!Array.isArray(clipPubkeys) || clipPubkeys.length === 0) {
      console.error("[Oracle] userArgs.clip_pubkeys deve ser um array não vazio.");
      return { canExec: false, message: "clip_pubkeys inválido." };
    }

    const programId = new PublicKey(programIdStr);
    let oracleKeypair: Keypair;
    try {
      oracleKeypair = Keypair.fromSecretKey(bs58.decode(oracleSk.trim()));
    } catch (e) {
      console.error("[Oracle] ORACLE_PRIVATE_KEY base58 inválida.", e);
      return { canExec: false, message: "Chave oracle inválida." };
    }

    const connection = new Connection(rpcUrl, "confirmed");
    configureOracleConnection(connection);

    const feedAccount = feedPkStr ? new PublicKey(feedPkStr.trim()) : undefined;

    const program = createClipRewardsProgram(connection, oracleKeypair, programId);
    const submittedSigs: string[] = [];

    // Fluxo por clipe: API social -> assinatura Ed25519 -> Switchboard -> on-chain
    for (const pkStr of clipPubkeys as string[]) {
      const clipPk = new PublicKey(pkStr.trim());
      let clip;
      try {
        clip = await fetchDecodedClip(program, clipPk);
      } catch (e) {
        console.error(`[Oracle] Não foi possível ler conta clip ${pkStr}:`, e);
        continue;
      }

      let stats;
      try {
        if (clip.platform === ClipPlatform.TikTok) {
          if (!tiktokToken) {
            console.error("[Oracle] TIKTOK_TOKEN ausente para clipe TikTok.");
            continue;
          }
          stats = await fetchVideoStats(clip.videoId, tiktokToken);
        } else if (clip.platform === ClipPlatform.Instagram) {
          if (!instagramToken) {
            console.error("[Oracle] INSTAGRAM_TOKEN ausente para clipe Instagram.");
            continue;
          }
          stats = await fetchMediaStats(clip.videoId, instagramToken);
        } else {
          console.warn(`[Oracle] Plataforma desconhecida (u8=${clip.platform}) para ${pkStr}`);
          continue;
        }
      } catch (e) {
        console.error(`[Oracle] Falha nas métricas sociais para ${pkStr}:`, e);
        continue;
      }

      try {
        if (feedAccount) {
          await publishToFeed(stats, feedAccount);
        } else {
          console.warn("[Oracle] SWITCHBOARD_FEED_PUBKEY não definido — pulando publicação Switchboard.");
        }
      } catch (e) {
        console.error(`[Oracle] Falha Switchboard para ${pkStr}:`, e);
      }

      try {
        const sig = await updateViews(stats, clipPk, connection, oracleKeypair, programId);
        submittedSigs.push(sig);
        console.log(`[Oracle] update_views tx=${sig} clip=${pkStr}`);
      } catch (e) {
        console.error(`[Oracle] Falha on-chain update_views para ${pkStr}:`, e);
      }
    }

    /**
     * O formato `callData` { to, data } do Gelato Automate é voltado a contratos EVM.
     * Aqui as transações Solana já são enviadas via RPC dentro desta função (padrão usual
     * para oráculos SVM). Retornamos canExec:false com resumo; use relay personalizado se
     * precisar encadear execução Automate exclusivamente via callData.
     */
    return {
      canExec: false,
      message: `Processado ${clipPubkeys.length} clip(s). Submetidas: ${submittedSigs.length}. Sigs: ${submittedSigs.join(", ") || "nenhuma"}`,
    };
  } catch (err) {
    console.error("[Oracle] Erro não tratado no onRun:", err);
    return { canExec: false, message: `Erro: ${err instanceof Error ? err.message : String(err)}` };
  }
});
