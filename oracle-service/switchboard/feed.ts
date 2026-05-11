import * as sb from "@switchboard-xyz/on-demand";
import { Connection, PublicKey } from "@solana/web3.js";

import type { VideoStats } from "./types";

/**
 * Conexão Solana usada pelo feed (definida pelo orquestrador antes de publicar).
 * Em scripts Node, chame `configureOracleConnection` após abrir a `Connection`.
 */
let sharedConnection: Connection | undefined;

/** Injeta a conexão RPC usada por Switchboard On-Demand e pelo restante do oracle. */
export function configureOracleConnection(connection: Connection): void {
  sharedConnection = connection;
}

function requireConnection(): Connection {
  if (!sharedConnection) {
    throw new Error("configureOracleConnection() precisa ser chamado antes de publishToFeed()");
  }
  return sharedConnection;
}

/**
 * Publica/atualiza o feed Switchboard On-Demand com o valor de visualizações.
 *
 * Nota: PullFeed agrega resultados de jobs de oracle (Crossbar/gateway). Este método
 * integra o SDK: carrega o programa On-Demand, tenta obter instruções `fetchUpdateIx`
 * para manter o feed sincronizado com a rede de oráculos. O valor canônico das métricas
 * continua sendo a transação `update_views` no programa `clip_rewards`; alinhe jobs
 * Crossbar para espelhar essa fonte se desejar consenso off-chain adicional.
 */
export async function publishToFeed(stats: VideoStats, feedAccount: PublicKey): Promise<void> {
  const connection = requireConnection();
  try {
    const program = await sb.AnchorUtils.loadProgramFromConnection(connection);
    const feed = new sb.PullFeed(program, feedAccount);

    console.log(
      `[Switchboard] Feed ${feedAccount.toBase58()} — views=${stats.views.toString()} likes=${stats.likes.toString()} (id=${stats.videoId})`,
    );

    const [instructions] = await feed.fetchUpdateIx(
      {
        numSignatures: 3,
        solanaRpcUrl: connection.rpcEndpoint,
      },
      false,
    );

    if (instructions?.length) {
      console.log(
        `[Switchboard] fetchUpdateIx retornou ${instructions.length} instrução(ões); inclua-as numa transação v0 assinada pelo payer (` +
          "`asV0Tx`" +
          ` do pacote on-demand) para fechar o ciclo no gateway.`,
      );
    } else {
      console.warn("[Switchboard] fetchUpdateIx não retornou instruções — verifique queue/gateway.");
    }
  } catch (err) {
    console.error("[Switchboard] Falha ao preparar atualização do feed:", err);
    throw err;
  }
}
