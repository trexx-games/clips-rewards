import axios, { type AxiosError } from "axios";

import type { VideoStats } from "../switchboard/types";

const TIKTOK_VIDEO_QUERY = "https://open.tiktokapis.com/v2/video/query/";

interface TikTokVideoItem {
  id?: string;
  view_count?: number;
  like_count?: number;
  share_count?: number;
}

interface TikTokQueryResponse {
  data?: {
    videos?: TikTokVideoItem[];
  };
  error?: { message?: string; code?: string };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Consulta estatísticas de um vídeo TikTok (API v2) com retry exponencial (máx. 3 tentativas).
 */
export async function fetchVideoStats(videoId: string, bearerToken: string): Promise<VideoStats> {
  const headers = { Authorization: `Bearer ${bearerToken}` };
  const body = {
    filters: { video_ids: [videoId] },
  };

  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const { data } = await axios.post<TikTokQueryResponse>(
        `${TIKTOK_VIDEO_QUERY}?fields=like_count,share_count,view_count`,
        body,
        { headers, timeout: 30_000 },
      );

      if (data.error?.message) {
        console.error(`[TikTok] Erro API: ${data.error.code ?? "?"} — ${data.error.message}`);
        throw new Error(data.error.message);
      }

      const video = data.data?.videos?.[0];
      if (!video?.id) {
        throw new Error(`Vídeo não encontrado: ${videoId}`);
      }

      const views = BigInt(video.view_count ?? 0);
      const likes = BigInt(video.like_count ?? 0);
      const shares = BigInt(video.share_count ?? 0);
      const timestamp = Math.floor(Date.now() / 1000);

      return {
        likes,
        shares,
        timestamp,
        videoId,
        views,
      };
    } catch (err) {
      lastError = err;
      const ax = err as AxiosError;
      const status = ax.response?.status;
      const isRateLimited = status === 429;
      console.error(
        `[TikTok] Falha ao buscar ${videoId} (tentativa ${attempt + 1}/3):`,
        ax.message ?? err,
      );
      if (attempt < 2 && isRateLimited) {
        const backoffMs = 500 * 2 ** attempt;
        console.warn(`[TikTok] Rate limit — aguardando ${backoffMs}ms antes de retentar.`);
        await sleep(backoffMs);
        continue;
      }
      if (attempt < 2) {
        const backoffMs = 300 * 2 ** attempt;
        await sleep(backoffMs);
        continue;
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
