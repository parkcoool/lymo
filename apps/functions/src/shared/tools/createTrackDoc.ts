import { TrackSchema, type Track } from "@lymo/schemas/doc";
import { ERROR_CODES } from "@lymo/schemas/error";
import admin from "firebase-admin";

import KnownError from "@/shared/errors/KnownError";

import { indexedRecording, preservesMatch, providerSearch, recordingRef } from "./recordingIndex";
import { trackSummary } from "./trackSummary";

export async function createTrackDoc(trackId: string, candidate: Track, playerSeconds?: number) {
  const input = providerSearch(candidate);
  const reusable = (track: Track) => playerSeconds === undefined ||
    preservesMatch(input, playerSeconds, track);
  const db = admin.firestore();
  const trackRef = db.collection("tracks").doc(trackId);
  const summaryRef = db.collection("trackSummaries").doc(trackId);

  return db.runTransaction(async (tx) => {
    const indexed = candidate.lyricsTiming === "plain" ? null : await indexedRecording(input, tx);
    if (indexed?.kind === "match" && reusable(indexed.data)) return { id: indexed.id, data: indexed.data };
    const existing = (await tx.get(trackRef)).data();
    const parsed = TrackSchema.safeParse(existing ?? candidate);
    if (!parsed.success) throw new KnownError(ERROR_CODES.TRACK_LOOKUP_FAILED);
    const track = parsed.data;
    if (!reusable(track)) throw new KnownError(ERROR_CODES.EXTERNAL_TRACK_NOT_FOUND);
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

// Keep listener choices separate from the automatic recording index. Even
// identical titles, artists and durations may have different words or timing.
export async function createSelectedTrack(providerId: number, fingerprint: string, candidate: Track) {
  const id = `choice-${providerId}-${fingerprint}`;
  const db = admin.firestore();
  const ref = db.collection("tracks").doc(id);
  return db.runTransaction(async tx => {
    const existing = (await tx.get(ref)).data();
    if (existing) return { id, data: TrackSchema.parse(existing) };
    tx.create(ref, candidate);
    tx.set(db.collection("trackSummaries").doc(id), trackSummary(candidate));
    return { id, data: candidate };
  });
}
