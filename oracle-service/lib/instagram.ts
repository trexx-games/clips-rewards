import axios, { type AxiosError } from "axios";

import type { VideoStats } from "../switchboard/types";

const GRAPH_BASE = "https://graph.instagram.com/v18.0";

interface IgMediaCore {
  like_count?: number;
  comments_count?: number;
  media_type?: string;
}

/**
 * Tenta obter contagem de views/reproduções via endpoint de insights.
 */
async function fetchInsightsViews(mediaId: string, accessToken: string): Promise<bigint> {
  try {
    const { data } = await axios.get<{ data?: Array<{ name?: string; values?: Array<{ value?: number }> }> }>(
      `${GRAPH_BASE}/${encodeURIComponent(mediaId)}/insights`,
      {
        params: {
          access_token: accessToken,
          metric: "views,reach,total_interactions,video_views",
        },
        timeout: 30_000,
      },
    );
    const rows = data.data ?? [];
    for (const row of rows) {
      const name = row.name?.toLowerCase() ?? "";
      if (name.includes("view") || name.includes("reach") || name === "plays") {
        const v = row.values?.[0]?.value ?? 0;
        return BigInt(Math.trunc(v));
      }
    }
  } catch (e) {
    console.warn("[Instagram] Insights não disponíveis (permissão ou tipo de mídia).", e);
  }
  return 0n;
}

/**
 * Estatísticas de mídia Instagram (Graph API v18).
 */
export async function fetchMediaStats(mediaId: string, accessToken: string): Promise<VideoStats> {
  try {
    const { data } = await axios.get<IgMediaCore>(`${GRAPH_BASE}/${encodeURIComponent(mediaId)}`, {
      params: {
        access_token: accessToken,
        fields: "like_count,comments_count,media_type",
      },
      timeout: 30_000,
    });

    const views = await fetchInsightsViews(mediaId, accessToken);
    const likes = BigInt(data.like_count ?? 0);
    const shares = 0n;
    const timestamp = Math.floor(Date.now() / 1000);

    return {
      likes,
      shares,
      timestamp,
      videoId: mediaId,
      views,
    };
  } catch (err) {
    const ax = err as AxiosError;
    console.error(`[Instagram] Falha ao buscar mídia ${mediaId}:`, ax.response?.data ?? ax.message);
    throw err;
  }
}
