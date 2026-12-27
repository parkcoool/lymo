import { ERROR_CODES } from "@lymo/schemas/error";
import {
  RetrieveTrackNotiInputSchema as InputSchema,
  RetrieveTrackNotiOutputSchema as OutputSchema,
} from "@lymo/schemas/functions";
import admin from "firebase-admin";
import { logger } from "firebase-functions";

import { ai } from "@/config";
import { generateTrackInsightFlow } from "@/domains/track/flows/generateTrackInsight/flow";
import { insightScore, SCORE_THRESHOLD } from "@/domains/track/flows/generateTrackInsight/scoring";
import KnownError from "@/shared/errors/KnownError";
import { cacheRecording } from "@/shared/tools/createRetrieveTrackCacheDoc";
import { getTrackDoc } from "@/shared/tools/getTrackDoc";
import { resolveTrack } from "@/shared/tools/resolveTrack";

import { canCacheInsight, insightScoreKey, readInsightScores } from "./scoreCache";

const noNotification = { success: true, data: null } as const;

export const retrieveTrackNoti = ai.defineFlow(
  {
    name: "retrieveTrackNoti",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
  },
  async ({ language, datetime, weather, supportsSources, ...trackInfo }) => {
    try {
      let track = await getTrackDoc(trackInfo);
      if (!track) {
        // Background lookups can reuse stored tracks but never create new ones.
        const resolved = await resolveTrack(trackInfo);
        track = resolved.stored;
        if (!track) return noNotification;
        await cacheRecording(trackInfo, track, Boolean(resolved.metadata));
      }

      const { id: trackId, data } = track;
      const key = insightScoreKey(language, supportsSources);
      const previous = readInsightScores(data, key);
      if (previous && insightScore(previous) < SCORE_THRESHOLD) return noNotification;

      const insight = await generateTrackInsightFlow({
        trackInfo: {
          title: data.title.slice(0, 200),
          artists: data.artists.slice(0, 8).map((name) => name.slice(0, 200)),
          album: data.album?.slice(0, 200) ?? null,
        },
        lyrics: (data.lyrics.lrclib ?? []).slice(0, 100).map((lyric) => lyric.text).join("\n").slice(0, 6_000),
        config: { language, datetime, weather, supportsSources },
      }, { abortSignal: AbortSignal.timeout(25_000) });

      if (!previous && insight.message && canCacheInsight(supportsSources, insight.generation)) {
        const db = admin.firestore();
        const ref = db.collection("tracks").doc(trackId);
        await db.runTransaction(async (tx) => {
          const current = (await tx.get(ref)).data();
          if (current && !readInsightScores(current, key)) {
            tx.update(ref, {
              [`insightScores.${key}`]: { scores: insight.scores, generation: insight.generation },
              insightGeneration: insight.generation,
            });
          }
        });
      }

      if (!insight.message || insightScore(insight.scores) < SCORE_THRESHOLD) return noNotification;
      return { success: true as const, data: { trackId, message: insight.message, generation: insight.generation } };
    } catch (error) {
      if (error instanceof KnownError) {
        logger.info("Track insight request failed", { code: error.code });
        return { success: false as const, error: error.code, message: error.message };
      }
      logger.error("Unexpected track insight error", { type: error instanceof Error ? error.name : "unknown" });
      return { success: false as const, error: ERROR_CODES.TRACK_LOOKUP_FAILED };
    }
  }
);
