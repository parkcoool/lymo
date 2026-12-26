import { randomUUID } from "node:crypto";

import { ERROR_CODES } from "@lymo/schemas/error";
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

import {
  FinishedStory,
  STORY_WORKER_TIMEOUT_SECONDS,
  STALE_REQUEST_MS,
  isRequestStale,
  publishFailed,
  publishFinished,
  storyRequestRef,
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
    await ref.transaction((current) => {
      if (!canStart(current)) return;
      return {
        ...search,
        ...(sectionNotesAttempt ? { retrySectionNotes: true, sectionNotesAttempt } : {}),
        language,
        ownerUid: uid,
        status: "PENDING",
        updatedAt: new Date(now).toISOString(),
        activeUntil: now + STALE_REQUEST_MS,
        attempt,
      };
    }, undefined, false);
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
    const claim = await ref.transaction((record) => {
      // An uncached RTDB transaction can first supply null. The server then
      // retries against the existing record if the path is populated.
      if (record === null) return null;
      if (record?.attempt !== attempt || record?.status !== "PENDING" || record.worker) return;
      return { ...record, worker, startedAt, activeUntil: startedAt + STALE_REQUEST_MS };
    }, undefined, false);
    if (!claim.committed || !claim.snapshot.exists()) return;

    const request = { ref, attempt, worker };
    const parsed = StoryRequestSchema.safeParse(claim.snapshot.val());
    if (!parsed.success || parsed.data.status !== "PENDING") {
      await publishFailed(request, ERROR_CODES.INVALID_INPUT);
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
      await publishFailed(request, ERROR_CODES.INVALID_INPUT);
      return;
    }
    let story: FinishedStory;
    try {
      // All 11 functions share one entry point. Only a claimed job needs the AI stack.
      const { getOrCreateTrack } = await import("@/shared/tools/getOrCreateTrack.js");
      const { ensureDefaultStory } = await import("./helpers.js");
      const track = await getOrCreateTrack(target);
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
      logger.warn("Story request closed with an error", { requestId: event.params.requestId, code });
      await publishFailed(request, code);
      return;
    }

    await publishFinished(request, story);
  }
);
