import type { Story, Track } from "@lymo/schemas/doc";
import { ReportStoryInputSchema, type ReportStoryOutput } from "@lymo/schemas/functions";
import admin from "firebase-admin";
import { HttpsError, onCall } from "firebase-functions/https";

import { authenticatedInput, documentKey, enforceAppCheck, takeQuota } from "@/shared/http/callable";

const HOUR = 3_600_000;
const RETAIN_MS = 30 * 24 * HOUR;

function unavailable() {
  return new HttpsError("not-found", "신고할 해석을 찾지 못했어요.");
}

// A reservation is not evidence of a published preview. This private receipt
// is written atomically with the AI output, and expires with the request.
async function visiblePreview(uid: string, trackId: string, language: string, storyId: string) {
  const key = documentKey(uid, language, trackId);
  const active = (await admin.database().ref("storyRequestsV2/" + key).get()).val();
  if (active?.ownerUid !== uid || active.review?.storyId !== storyId) throw unavailable();
  return active.review as { previewAt?: string; opening?: string };
}

// One issue per output, position and reason. Never store reporter identity,
// free text or lyrics in the queue. Retries do not extend retention.
export const reportStory = onCall({ enforceAppCheck }, async (request): Promise<ReportStoryOutput> => {
  const { uid, input } = authenticatedInput(request, ReportStoryInputSchema);
  await takeQuota("reportStory", uid, 20, HOUR, 500);
  const { storyId, trackId, language, line, reason, stage, savedAt } = input;
  const review = stage === "saved" ? undefined : await visiblePreview(uid, trackId, language, storyId);
  const opening = stage === "opening" ? review?.opening : undefined;
  if (stage === "opening" && !opening) throw unavailable();
  const version = stage === "saved" ? savedAt : opening ? documentKey(opening) : review?.previewAt;
  if (typeof version !== "string") throw unavailable();
  const db = admin.firestore();
  const ref = db.collection("storyReports").doc(documentKey(storyId, stage, version, line ?? -1, reason));

  await db.runTransaction(async tx => {
    const [stored, trackDoc, previous] = await tx.getAll(
      db.collection("stories").doc(storyId), db.collection("tracks").doc(trackId), ref
    );
    const story = stored.data() as Story | undefined;
    const track = trackDoc.data() as Track | undefined;
    if (!track) throw unavailable();
    if (story && (story.trackId !== trackId || story.language !== language || story.userId !== "bot")) throw unavailable();
    if (stage === "saved" && (!story || story.updatedAt !== version)) throw unavailable();
    if (line !== undefined) {
      const lyrics = track.lyrics;
      const rows = story ? lyrics?.[story.lyricsProvider] : lyrics?.lrclib?.length ? lyrics.lrclib : lyrics?.none;
      if (!rows?.[line]) throw new HttpsError("invalid-argument", "가사 위치를 확인해 주세요.");
    }
    const now = Date.now();
    if (previous.exists && previous.data()?.expiresAt?.toMillis() > now) return;
    tx.set(ref, { storyId, trackId, language, reason, stage, version, ...(opening && { opening }),
      ...(line !== undefined && { line }), createdAt: new Date(now), expiresAt: new Date(now + RETAIN_MS) });
  });
  return { accepted: true };
});
