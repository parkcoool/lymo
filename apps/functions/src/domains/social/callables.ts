import { Bucket, Story } from "@lymo/schemas/doc";
import {
  CreateReactionInputSchema,
  RecordStoryViewInputSchema,
  SetFavoriteInputSchema,
} from "@lymo/schemas/functions";
import { ReactionEmojiSchema } from "@lymo/schemas/shared";
import admin from "firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/https";

import { authenticatedInput, documentKey, enforceAppCheck, takeQuota } from "@/shared/http/callable";
import { countAfter, updateTrackStats } from "@/shared/tools/trackSummary";

const HOUR = 60 * 60 * 1000;
const VIEW_WINDOW = 30 * 60 * 1000;
const BUCKET_SECONDS = 5;

function missingStory() {
  return new HttpsError("not-found", "해석을 찾을 수 없습니다.");
}

function validBucketCounts(previous: Bucket | undefined): Bucket["counts"] {
  const counters = Object.entries(previous?.counts ?? {}).filter(([key, count]) =>
    (key === "comment" || ReactionEmojiSchema.safeParse(key).success) &&
    typeof count === "number" &&
    Number.isSafeInteger(count) &&
    count >= 0
  );
  return Object.fromEntries(counters);
}

export const setFavorite = onCall({ enforceAppCheck }, async (request) => {
  const { uid, input } = authenticatedInput(request, SetFavoriteInputSchema);
  await takeQuota("setFavorite", uid, 120, HOUR);

  const db = admin.firestore();
  const storyRef = db.collection("stories").doc(input.storyId);
  const favoriteRef = storyRef.collection("favorites").doc(uid);

  return db.runTransaction(async (tx) => {
    const [snapshot, previousFavorite] = await tx.getAll(storyRef, favoriteRef);
    const story = snapshot.data() as Story | undefined;
    if (!story) throw missingStory();

    if (previousFavorite.exists === input.favorite) {
      return { favorite: input.favorite, favoriteCount: countAfter(story.stats.favoriteCount, 0) };
    }

    const track = await tx.get(db.collection("tracks").doc(story.trackId));
    const delta = input.favorite ? 1 : -1;
    const favoriteCount = countAfter(story.stats.favoriteCount, delta);

    if (input.favorite) tx.create(favoriteRef, { userId: uid, createdAt: FieldValue.serverTimestamp() });
    else tx.delete(favoriteRef);
    tx.update(storyRef, { "stats.favoriteCount": favoriteCount });
    updateTrackStats(tx, track, "favoriteCount", delta);
    return { favorite: input.favorite, favoriteCount };
  });
});

export const recordStoryView = onCall({ enforceAppCheck }, async (request) => {
  const { uid, input } = authenticatedInput(request, RecordStoryViewInputSchema);
  await takeQuota("recordStoryView", uid, 120, HOUR);

  const db = admin.firestore();
  const storyRef = db.collection("stories").doc(input.storyId);
  const viewRef = db.collection("recentStoryViews").doc(documentKey(input.storyId, uid));
  const now = Date.now();

  return db.runTransaction(async (tx) => {
    const [snapshot, previousView] = await tx.getAll(storyRef, viewRef);
    const story = snapshot.data() as Story | undefined;
    if (!story) throw missingStory();

    const view = previousView.data();
    if (typeof view?.viewedAt === "number" && view.viewedAt + VIEW_WINDOW > now) {
      return { viewCount: countAfter(story.stats.viewCount, 0) };
    }

    const track = await tx.get(db.collection("tracks").doc(story.trackId));
    const viewCount = countAfter(story.stats.viewCount, 1);
    tx.set(viewRef, { viewedAt: now, expiresAt: new Date(now + VIEW_WINDOW) });
    tx.update(storyRef, { "stats.viewCount": viewCount });
    updateTrackStats(tx, track, "viewCount", 1);
    return { viewCount };
  });
});

export const createReaction = onCall({ enforceAppCheck }, async (request) => {
  const { uid, input } = authenticatedInput(request, CreateReactionInputSchema);
  await takeQuota("createReaction", uid, 40, 60 * 1000);

  const db = admin.firestore();
  const storyRef = db.collection("stories").doc(input.storyId);
  const reactionRef = storyRef.collection("reactions").doc(documentKey(uid, input.operationId));
  const bucketIndex = Math.floor(input.timestampInSeconds / BUCKET_SECONDS);
  const bucketId = String(bucketIndex);
  const bucketRef = storyRef.collection("buckets").doc(bucketId);

  return db.runTransaction(async (tx) => {
    const story = (await tx.get(storyRef)).data() as Story | undefined;
    if (!story) throw missingStory();

    const [trackSnapshot, reactionSnapshot, bucketSnapshot] = await tx.getAll(
      db.collection("tracks").doc(story.trackId), reactionRef, bucketRef
    );
    const track = trackSnapshot.data();
    const duration = track?.durationInSeconds;
    if (typeof duration !== "number" || input.timestampInSeconds >= duration) {
      throw new HttpsError("invalid-argument", "곡의 재생 범위를 벗어났습니다.");
    }

    const existing = reactionSnapshot.data();
    const previousBucket = bucketSnapshot.data() as Bucket | undefined;
    const counts = validBucketCounts(previousBucket);
    if (existing) {
      if (
        !previousBucket ||
        existing.timestampInSeconds !== input.timestampInSeconds ||
        existing.type !== input.type ||
        existing.content !== input.content
      ) {
        throw new HttpsError("already-exists", "이미 사용한 반응 요청입니다.");
      }
      return { bucketId, bucket: { ...previousBucket, counts } };
    }

    const start = bucketIndex * BUCKET_SECONDS;
    const key = input.type === "comment" ? "comment" : input.content;
    counts[key] = countAfter(counts[key], 1);
    const bucket = { start, end: start + BUCKET_SECONDS, counts };
    tx.create(reactionRef, {
      userId: uid,
      timestampInSeconds: input.timestampInSeconds,
      type: input.type,
      content: input.content,
      createdAt: FieldValue.serverTimestamp(),
    });
    tx.set(bucketRef, bucket);
    return { bucketId, bucket };
  });
});
