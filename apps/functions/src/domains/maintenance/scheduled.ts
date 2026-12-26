import { isDeepStrictEqual } from "node:util";

import { Track } from "@lymo/schemas/doc";
import { ERROR_CODES } from "@lymo/schemas/error";
import admin from "firebase-admin";
import { FieldPath } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { onDocumentWritten } from "firebase-functions/firestore";
import { onSchedule } from "firebase-functions/scheduler";

import { trackSummary } from "@/shared/tools/trackSummary";

import {
  isRequestStale,
  REQUEST_RETENTION_MS,
  storyRequestRef,
  storyResult,
} from "../story/triggers/onStoryRequestCreate/utils";

const SUMMARY_FIELDS = [
  "title", "artists", "album", "albumArt", "durationInSeconds", "publishedAt",
  "createdAt", "stats", "storyCount", "scores", "lyricsTiming", "lyrics",
] as const;
// The worker needs the lyric count and first timestamp of legacy recordings.
// Keep the page bounded even when a track approaches Firestore’s document limit.
const PAGE_SIZE = 25;
const PAGES_PER_RUN = 10;

export const backfillTrackSummaries = onSchedule("every 5 minutes", async () => {
  const db = admin.firestore();
  const stateRef = db.collection("maintenance").doc("trackSummariesV8");
  for (let page = 0; page < PAGES_PER_RUN; page++) {
    const done = await db.runTransaction(async (tx) => {
      const state = (await tx.get(stateRef)).data();
      if (state?.complete) return true;

      let query = db.collection("tracks").select(...SUMMARY_FIELDS)
        .orderBy(FieldPath.documentId()).limit(PAGE_SIZE);
      if (state?.cursor) query = query.startAfter(state.cursor);

      const tracks = (await tx.get(query)).docs;
      let skippedCount = 0;
      for (const track of tracks) {
        try {
          tx.set(db.collection("trackSummaries").doc(track.id), trackSummary(track.data() as Track));
        } catch {
          skippedCount++;
          logger.warn("Track cannot be included in summary backfill");
        }
      }

      const complete = tracks.length < PAGE_SIZE;
      tx.set(stateRef, {
        complete,
        cursor: tracks[tracks.length - 1]?.id ?? state?.cursor ?? null,
        skippedCount: (state?.skippedCount ?? 0) + skippedCount,
      });
      return complete;
    });
    if (done) return;
  }
});

// Support old app versions during rollout and changes made outside the callables.
export const syncTrackSummary = onDocumentWritten(
  { document: "tracks/{trackId}", retry: true },
  async ({ params: { trackId } }) => {
    const db = admin.firestore();
    const trackRef = db.collection("tracks").doc(trackId);
    const summaryRef = db.collection("trackSummaries").doc(trackId);
    await db.runTransaction(async (tx) => {
      const [trackSnapshot, summarySnapshot] = await tx.getAll(trackRef, summaryRef);
      const track = trackSnapshot.data() as Track | undefined;
      const currentSummary = summarySnapshot.data();
      if (!track) {
        if (currentSummary) tx.delete(summaryRef);
        return;
      }

      const summary = trackSummary(track);
      if (!isDeepStrictEqual(currentSummary, summary)) tx.set(summaryRef, summary);
    });
  }
);

export const maintainStoryRequests = onSchedule("every 5 minutes", async () => {
  const now = Date.now();
  const requests = admin.database().ref("storyRequestsV2");
  const [expired, stalled] = await Promise.all([
    requests.orderByChild("updatedAt").endAt(new Date(now - REQUEST_RETENTION_MS).toISOString())
      .limitToFirst(250).get(),
    requests.orderByChild("activeUntil").startAt(1).endAt(now).limitToFirst(250).get(),
  ]);
  const db = admin.firestore();

  const operations: Promise<unknown>[] = [];
  expired.forEach((snapshot) => {
    const key = snapshot.key;
    if (!key) return;
    const { updatedAt } = snapshot.val();
    operations.push(storyRequestRef(key).transaction((current) => {
      if (current === null) return null;
      if (current.updatedAt !== updatedAt) return;
      const active = current.status === "PENDING" || current.status === "IN_PROGRESS";
      if (active && current.ownerUid) return;
      return null;
    }, undefined, false));
  });

  await Promise.all(operations);
  operations.length = 0;
  stalled.forEach((snapshot) => {
    const key = snapshot.key;
    if (!key) return;
    const { attempt } = snapshot.val();
    if (typeof attempt !== "string" || !/^[0-9a-f-]{36}$/.test(attempt)) return;
    operations.push((async () => {
      const receipt = (await db.collection("storyCompletionReceipts").doc(attempt).get()).data();
      const result = await storyRequestRef(key).transaction((current) => {
        if (current === null) return null;
        if (current.attempt !== attempt || !isRequestStale(current, now) ||
          (current.status !== "PENDING" && current.status !== "IN_PROGRESS")) return;
        const terminal = receipt?.storyId
          ? {
            status: "FINISHED",
            storyId: receipt.storyId,
            ...(typeof receipt.sectionNotesAttempt === "string"
              ? { sectionNotesAttempt: receipt.sectionNotesAttempt }
              : {}),
          }
          : { status: "FAILED", errorCode: ERROR_CODES.AI_GENERATION_FAILED };
        return { ownerUid: current.ownerUid, updatedAt: new Date(now).toISOString(),
          ...(current.review && { review: current.review }), ...terminal };
      }, undefined, false);
      if (result.committed && result.snapshot.exists()) {
        const code = receipt?.storyId ? "finished" : ERROR_CODES.AI_GENERATION_FAILED;
        logger.info("Story result", storyResult(snapshot.val(), code, true, now));
      }
    })());
  });
  await Promise.all(operations);
});

export const cleanExpiredServerData = onSchedule("every 5 minutes", async () => {
  const db = admin.firestore();
  const cutoff = new Date();
  const collections = [
    "callableQuotas", "recentStoryViews", "storyGenerationJobs", "storyCompletionReceipts", "notificationJobs", "storyReports",
  ];
  await Promise.all(collections.map(async (collection) => {
    const candidates = await db.collection(collection).where("expiresAt", "<=", cutoff).limit(300).get();
    await Promise.all(candidates.docs.map((candidate) => db.runTransaction(async (tx) => {
      const data = (await tx.get(candidate.ref)).data();
      if (typeof data?.expiresAt?.toMillis === "function" && data.expiresAt.toMillis() <= cutoff.getTime()) {
        tx.delete(candidate.ref);
      }
    })));
  }));
});
