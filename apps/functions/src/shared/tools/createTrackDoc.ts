import { TrackSchema, type Track } from "@lymo/schemas/doc";
import { ERROR_CODES } from "@lymo/schemas/error";
import admin from "firebase-admin";

import KnownError from "@/shared/errors/KnownError";

import { indexedRecording, providerSearch, recordingRef } from "./recordingIndex";
import { trackSummary } from "./trackSummary";

export async function createTrackDoc(trackId: string, candidate: Track) {
  const input = providerSearch(candidate);
  const db = admin.firestore();
  const trackRef = db.collection("tracks").doc(trackId);
  const summaryRef = db.collection("trackSummaries").doc(trackId);

  return db.runTransaction(async (tx) => {
    const indexed = candidate.lyricsTiming === "plain" ? null : await indexedRecording(input, tx);
    if (indexed?.kind === "match") return { id: indexed.id, data: indexed.data };
    const existing = (await tx.get(trackRef)).data();
    const parsed = TrackSchema.safeParse(existing ?? candidate);
    if (!parsed.success) throw new KnownError(ERROR_CODES.TRACK_LOOKUP_FAILED);
    const track = parsed.data;
    if (!existing) tx.create(trackRef, track);
    tx.set(summaryRef, trackSummary(track));
    if (track.lyricsTiming === "plain") return { id: trackId, data: track };
    // Index the provider's verified fields, never the raw player query.
    const second = Math.round(track.durationInSeconds);
    // Two recordings can share a duration and credits but swap guest roles.
    tx.set(recordingRef(providerSearch(track)), { [`s${second}_${trackId}`]: trackId }, { merge: true });
    return { id: trackId, data: track };
  });
}
