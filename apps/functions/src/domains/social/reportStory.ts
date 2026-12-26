import { isDeepStrictEqual } from "node:util";

import type { Story, Track } from "@lymo/schemas/doc";
import { ReportStoryInputSchema, type ReportStoryOutput } from "@lymo/schemas/functions";
import admin from "firebase-admin";
import { HttpsError, onCall } from "firebase-functions/https";

import type { StoryCheckpoint } from "@/domains/story/flows/generateStory/flow";
import { authenticatedInput, documentKey, enforceAppCheck, takeQuota } from "@/shared/http/callable";

import { draftOutput, reportedOutput } from "./reportedOutput";

const HOUR = 3_600_000;
const RETAIN_MS = 30 * 24 * HOUR;

function unavailable() {
  return new HttpsError("not-found", "신고할 해석을 찾지 못했어요.");
}

// A reservation is not evidence of a published preview. This private receipt
// is written atomically with the AI output, and expires with the request.
async function visiblePreview(uid: string, requestId: string | undefined, trackId: string, language: string, storyId: string) {
  if (!requestId) throw unavailable();
  const active = (await admin.database().ref("storyRequestsV2/" + requestId).get()).val();
  if (active?.ownerUid !== uid || active.review?.storyId !== storyId ||
    active.review.trackId !== trackId || active.review.language !== language) throw unavailable();
  return active.review as { lineMask?: string; previewVersion?: string; opening?: string; openingVersion?: string };
}

// One issue per output, position and reason. Never store reporter identity,
// free-form user input or the original lyric file. Retries do not extend retention.
export const reportStory = onCall({ enforceAppCheck }, async (request): Promise<ReportStoryOutput> => {
  const { uid, input } = authenticatedInput(request, ReportStoryInputSchema);
  await takeQuota("reportStory", uid, 20, HOUR, 500);
  const { storyId, trackId, language, line, reason, stage, version, requestId } = input;
  const review = stage === "saved" ? undefined : await visiblePreview(uid, requestId, trackId, language, storyId);
  const opening = stage === "opening" ? review?.opening : undefined;
  if (stage === "opening" && (!opening || review?.openingVersion !== version)) throw unavailable();
  if (stage === "preview" && (review?.previewVersion !== version ||
    (line !== undefined && review.lineMask?.[line] !== "1"))) throw unavailable();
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
    const lyrics = track.lyrics;
    const rows = story ? lyrics?.[story.lyricsProvider] : lyrics?.lrclib?.length ? lyrics.lrclib : lyrics?.none;
    // A draft can replace a legacy story sourced from another lyric file.
    // Its own server-issued mask proves visibility and gives the correct count.
    const lineCount = stage === "preview" ? review?.lineMask?.length : rows?.length;
    if (stage === "saved" && line !== undefined && !rows?.[line]) throw new HttpsError("invalid-argument", "가사 위치를 확인해 주세요.");
    const now = Date.now();
    const prior = previous.data();
    const retained = prior && prior.expiresAt?.toMillis() > now;
    if (retained && stage !== "preview") return;
    let output = stage === "saved" && story ? reportedOutput(story, line, lineCount) : undefined;
    if (stage === "preview") {
      // The generation transaction atomically moves a draft from the job to
      // the saved story. Resolve either form inside this same consistent read.
      if (story?.previewVersion === version) {
        output = reportedOutput(story, line, lineCount);
      } else {
        const job = (await tx.get(db.collection("storyGenerationJobs")
          .doc(documentKey(trackId, language, "bot")))).data();
        if (!job?.checkpoint || (job.reviewVersion ?? documentKey("legacy", job.inputKey)) !== version) {
          if (retained) return;
          throw unavailable();
        }
        output = reportedOutput(draftOutput(job.checkpoint as StoryCheckpoint), line, lineCount);
      }
      if (retained) {
        // A checkpoint grows field by field under one version. Keep evidence
        // from the first report and only add newly reported fields. The
        // original creation time and expiration must never move.
        const merged = { ...output, ...prior.output };
        if (output && !isDeepStrictEqual(merged, prior.output)) tx.update(ref, { output: merged });
        return;
      }
      if (!output) throw unavailable();
    }
    tx.set(ref, { storyId, trackId, language, reason, stage, version, ...(opening && { opening }), ...(output && { output }),
      ...(line !== undefined && { line }), createdAt: new Date(now), expiresAt: new Date(now + RETAIN_MS) });
  });
  return { accepted: true };
});
