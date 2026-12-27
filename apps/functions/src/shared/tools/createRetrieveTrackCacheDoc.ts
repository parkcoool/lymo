import type { Track } from "@lymo/schemas/doc";
import type { TrackSearch } from "@lymo/schemas/functions";
import admin from "firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import { logger } from "firebase-functions";

import { documentKey } from "@/shared/http/callable";

import { spellingKey } from "./getRetrieveTrackCacheDoc";
import { recordingScorer } from "./recordingIndex";

// Both background notifications and the player may receive a corrected
// duration. Only bind a correction to an exact, complete recording match.
export function cacheRecording(input: TrackSearch, stored: { id: string; data: Track }, corrected: boolean) {
  const { data } = stored;
  const confirmed = corrected && recordingScorer({ ...input, durationInSeconds: data.durationInSeconds })(
    data.title, data.artists, data.durationInSeconds
  ) >= 1;
  return createRetrieveTrackCacheDoc({ ...input, trackId: stored.id }, confirmed ? data : undefined);
}

interface CreateRetrieveTrackCacheInput {
  trackId: string;
  title: string;
  artist: string;
  durationInSeconds: number;
}

export async function createRetrieveTrackCacheDoc(input: CreateRetrieveTrackCacheInput, verified?: Track) {
  const key = documentKey(input.title, input.artist, input.durationInSeconds);
  try {
    await admin.firestore().collection("retrieveTrackCaches").doc(key).set({
      ...input,
      ...(verified && { spelling: spellingKey(input, input.trackId, verified) }),
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch (error) {
    logger.warn("Track already stored but its lookup cache could not be saved", {
      type: error instanceof Error ? error.name : "unknown",
    });
  }
}
