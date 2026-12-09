import { randomUUID } from "node:crypto";

import { ERROR_CODES } from "@lymo/schemas/error";
import { RequestStoryInputSchema } from "@lymo/schemas/functions";
import { StoryRequestSchema } from "@lymo/schemas/rtdb";
import { logger } from "firebase-functions";
import { onValueWritten } from "firebase-functions/database";
import { onCall } from "firebase-functions/https";
import { defineString } from "firebase-functions/params";

import { geminiApiKey, spotifyClientSecret, vertexAiKey } from "@/config/secrets";
import KnownError from "@/shared/errors/KnownError";
import { authenticatedInput, documentKey, enforceAppCheck, takeQuota } from "@/shared/http/callable";
import { getOrCreateTrack } from "@/shared/tools/getOrCreateTrack";

import { ensureDefaultStory } from "./helpers";
import {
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
  const { language, retry, ...search } = input;
  const requestId = "trackId" in search
    ? documentKey(uid, language, search.trackId)
    : documentKey(uid, language, search.title, search.artist, search.durationInSeconds);
  const ref = storyRequestRef(requestId);
  const now = Date.now();
  const existing = (await ref.get()).val();
  const canStart = (record: typeof existing) =>
    !record ||
    (record.ownerUid === uid &&
      (record.status === "FAILED" ? retry === true :
        record.status !== "FINISHED" && isRequestStale(record, now)));

  if (canStart(existing)) {
    await takeQuota("requestStory", uid, 12, 60 * 60 * 1000, 240);
    const attempt = randomUUID();
    await ref.transaction((current) => {
      if (!canStart(current)) return;
      return {
        ...search,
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
    secrets: [spotifyClientSecret, geminiApiKey, vertexAiKey],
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
    let storyId: string;
    try {
      const track = await getOrCreateTrack(target);
      storyId = await ensureDefaultStory({
        track: track.data,
        trackId: track.id,
        language: pending.language,
        request,
        deadline,
      });
    } catch (error) {
      const code = error instanceof KnownError ? error.code : ERROR_CODES.TRACK_LOOKUP_FAILED;
      logger.warn("Story request closed with an error", { requestId: event.params.requestId, code });
      await publishFailed(request, code);
      return;
    }

    await publishFinished(request, storyId);
  }
);
