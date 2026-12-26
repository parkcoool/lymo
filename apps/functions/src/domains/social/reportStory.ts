import type { Story, Track } from "@lymo/schemas/doc";
import { ReportStoryInputSchema, type ReportStoryOutput } from "@lymo/schemas/functions";
import admin from "firebase-admin";
import { HttpsError, onCall } from "firebase-functions/https";

import { authenticatedInput, documentKey, enforceAppCheck, takeQuota } from "@/shared/http/callable";

const HOUR = 3_600_000;
const RETAIN_MS = 30 * 24 * HOUR;

// The review queue contains one issue per interpretation, position and reason.
// Account identity is used by the separate quota check only. Repeated taps
// and network retries never increase a counter or extend retention.
export const reportStory = onCall({ enforceAppCheck }, async (request): Promise<ReportStoryOutput> => {
  const { uid, input } = authenticatedInput(request, ReportStoryInputSchema);
  await takeQuota("reportStory", uid, 20, HOUR, 500);
  const { storyId, trackId, language, line, reason } = input;
  const db = admin.firestore();
  const key = documentKey(storyId, line ?? -1, reason);
  const ref = db.collection("storyReports").doc(key);

  await db.runTransaction(async tx => {
    const [stored, trackDoc, previous] = await tx.getAll(
      db.collection("stories").doc(storyId), db.collection("tracks").doc(trackId), ref
    );
    const story = stored.data() as Story | undefined;
    const track = trackDoc.data() as Track | undefined;
    const missing = () => new HttpsError("not-found", "신고할 해석을 찾지 못했어요.");
    if (!track) throw missing();
    if (story) {
      if (story.trackId !== trackId || story.language !== language || story.userId !== "bot") throw missing();
    } else {
      // Visible previews can predate the canonical story document. Only
      // allow IDs reserved by our generator for this track and language.
      if (storyId !== documentKey(trackId, language, "bot")) throw missing();
      const [job, opening] = await tx.getAll(
        db.collection("storyGenerationJobs").doc(storyId), db.collection("storyOpeningClaims").doc(storyId)
      );
      if (!job.exists && !opening.exists) throw missing();
    }
    if (line !== undefined) {
      const lyrics = track.lyrics;
      const rows = story ? lyrics?.[story.lyricsProvider] : lyrics?.lrclib?.length ? lyrics.lrclib : lyrics?.none;
      if (!rows?.[line]) throw new HttpsError("invalid-argument", "가사 위치를 확인해 주세요.");
    }
    const now = Date.now();
    if (previous.exists && previous.data()?.expiresAt?.toMillis() > now) return;
    tx.set(ref, { storyId, trackId, language, reason, ...(line !== undefined && { line }),
      createdAt: new Date(now), expiresAt: new Date(now + RETAIN_MS) });
  });
  return { accepted: true };
});
