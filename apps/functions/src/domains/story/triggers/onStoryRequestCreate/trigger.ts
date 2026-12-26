import { randomUUID } from "node:crypto";

import { ERROR_CODES, type ErrorCode } from "@lymo/schemas/error";
import { RequestStoryInputSchema } from "@lymo/schemas/functions";
import { StoryRequestSchema } from "@lymo/schemas/rtdb";
import admin from "firebase-admin";
import { logger } from "firebase-functions";
import { onValueWritten } from "firebase-functions/database";
import { onCall } from "firebase-functions/https";
import { defineString } from "firebase-functions/params";

import { spotifyClientSecret } from "@/config/secrets";
import KnownError from "@/shared/errors/KnownError";
import { authenticatedInput, documentKey, enforceAppCheck, takeQuota } from "@/shared/http/callable";

import { startOpening } from "./opening";
import {
  FinishedStory,
  STORY_WORKER_TIMEOUT_SECONDS,
  STALE_REQUEST_MS,
  claimPendingRequest,
  isRequestStale,
  publishFailed,
  publishFinished,
  storyRequestRef,
  storyResult,
} from "./utils";

const databaseRegion = defineString("LYMO_DATABASE_REGION", { default: "us-central1" });

export const requestStory = onCall({ enforceAppCheck }, async (request) => {
  const { uid, input } = authenticatedInput(request, RequestStoryInputSchema);
  const { language } = input;
  const retry = "retry" in input && input.retry === true;
  const sectionNotesAttempt = "retrySectionNotes" in input ? input.sectionNotesAttempt : undefined;
  const search = "trackId" in input
    ? { trackId: input.trackId }
    : { title: input.title, artist: input.artist, durationInSeconds: input.durationInSeconds };
  const requestId = "trackId" in input
    ? documentKey(uid, language, input.trackId)
    : documentKey(uid, language, input.title, input.artist, input.durationInSeconds);
  const ref = storyRequestRef(requestId);
  const now = Date.now();
  const existing = (await ref.get()).val();
  let retryingFinishedStory = false;
  if (sectionNotesAttempt && existing?.status === "FINISHED" && existing.ownerUid === uid &&
    typeof existing.storyId === "string") {
    const story = (await admin.firestore().collection("stories").doc(existing.storyId).get()).data();
    retryingFinishedStory = story?.userId === "bot" && story.trackId === search.trackId &&
      story.language === language && story.sectionNotesStatus === "FAILED" &&
      story.sectionNotesAttempt === sectionNotesAttempt;
  }
  const canStart = (record: typeof existing) => {
    if (!record) return true;
    if (record.ownerUid !== uid) return false;
    if (record.status === "FINISHED") {
      // Another user can update the shared Story without changing this user's older receipt.
      return retryingFinishedStory && record.storyId === existing.storyId &&
        record.sectionNotesAttempt === existing.sectionNotesAttempt &&
        record.updatedAt === existing.updatedAt;
    }
    if (record.status === "FAILED") return retry || sectionNotesAttempt !== undefined;
    return isRequestStale(record, now);
  };

  if (canStart(existing)) {
    await takeQuota("requestStory", uid, 12, 60 * 60 * 1000, 240);
    const attempt = randomUUID();
    const started = await ref.transaction((current) => {
      if (!canStart(current)) return;
      return {
        ...search,
        // The foreground reader keeps a successful opening on retry.
        // Only carry that evidence, never the previous draft version.
        ...(typeof current?.review?.opening === "string" && current.review.opening &&
          typeof current.review.storyId === "string" && current.review.storyId &&
          typeof search.trackId === "string" && current.review.trackId === search.trackId && current.review.language === language && {
          review: { storyId: current.review.storyId, trackId: current.review.trackId, language,
            opening: current.review.opening, openingVersion: documentKey(current.review.opening) },
        }),
        ...(sectionNotesAttempt ? { retrySectionNotes: true, sectionNotesAttempt } : {}),
        language,
        ownerUid: uid,
        status: "PENDING",
        queuedAt: now,
        updatedAt: new Date(now).toISOString(),
        activeUntil: now + STALE_REQUEST_MS,
        attempt,
      };
    }, undefined, false);

    // Writing /attempt already started the independent full generation. Only the
    // first authenticated, quota-checked request for a track may try an opening.
    if (started.committed && !existing && !retry && !sectionNotesAttempt && "trackId" in input &&
      process.env.FUNCTIONS_EMULATOR !== "true") {
      await startOpening({ ref, attempt, ownerUid: uid, trackId: input.trackId, language });
    }
  }

  return { requestId };
});

export const processStoryRequest = onValueWritten(
  {
    ref: "/storyRequestsV2/{requestId}/attempt",
    region: databaseRegion,
    timeoutSeconds: STORY_WORKER_TIMEOUT_SECONDS,
    maxInstances: 5,
    concurrency: 4,
    retry: true,
    secrets: [spotifyClientSecret],
  },
  async (event) => {
    const attempt = event.data.after.val();
    if (typeof attempt !== "string" || attempt === event.data.before.val()) return;

    const ref = storyRequestRef(event.params.requestId);
    const worker = randomUUID();
    const startedAt = Date.now();
    const deadline = startedAt + (STORY_WORKER_TIMEOUT_SECONDS - 20) * 1000;
    const request = { ref, attempt, worker };
    const claimed = await claimPendingRequest(request, startedAt);
    if (!claimed) return;
    if (claimed.overview) logger.info("Story opening activated", { elapsedMs: Date.now() - startedAt });
    // Report only terminal writes for this attempt. A superseded worker
    // never counts as a completed story or logs any part of its payload.
    const outcome = (code: ErrorCode | "finished") =>
      logger.info("Story result", storyResult(claimed, code, false, Date.now()));
    const fail = async (code: ErrorCode) => {
      if (await publishFailed(request, code)) outcome(code);
    };
    const parsed = StoryRequestSchema.safeParse(claimed);
    if (!parsed.success || parsed.data.status !== "PENDING") {
      await fail(ERROR_CODES.INVALID_INPUT);
      return;
    }

    const pending = parsed.data;
    const target = "trackId" in pending
      ? { trackId: pending.trackId }
      : { title: pending.title, artist: pending.artist, durationInSeconds: pending.durationInSeconds };
    const sectionNotesAttempt = "retrySectionNotes" in pending && pending.retrySectionNotes
      ? pending.sectionNotesAttempt
      : undefined;
    if ("retrySectionNotes" in pending && pending.retrySectionNotes && !sectionNotesAttempt) {
      await fail(ERROR_CODES.INVALID_INPUT);
      return;
    }
    let story: FinishedStory;
    try {
      // The functions share one entry point. Only a claimed job needs the AI stack.
      const { getOrCreateTrack } = await import("@/shared/tools/getOrCreateTrack.js");
      const [track, { ensureDefaultStory }] = await Promise.all([
        getOrCreateTrack(target),
        import("./helpers.js"),
      ]);
      story = await ensureDefaultStory({
        track: track.data,
        trackId: track.id,
        language: pending.language,
        request,
        deadline,
        sectionNotesAttempt,
      });
    } catch (error) {
      const code = error instanceof KnownError ? error.code : ERROR_CODES.TRACK_LOOKUP_FAILED;
      await fail(code);
      return;
    }

    if (await publishFinished(request, story)) outcome("finished");
  }
);
