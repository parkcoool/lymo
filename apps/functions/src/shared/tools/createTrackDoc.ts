import { TrackSchema, type Track } from "@lymo/schemas/doc";
import type { TrackSearch } from "@lymo/schemas/functions";
import admin from "firebase-admin";

import { indexedRecording, recordingRef, sameRecording } from "./recordingIndex";
import { trackSummary } from "./trackSummary";

export async function createTrackDoc(trackId: string, candidate: Track, input: TrackSearch) {
  const db = admin.firestore();
  const trackRef = db.collection("tracks").doc(trackId);
  const summaryRef = db.collection("trackSummaries").doc(trackId);

  return db.runTransaction(async (tx) => {
    const indexed = await indexedRecording(input, tx);
    if (indexed) return indexed;
    const existing = (await tx.get(trackRef)).data();
    const track = existing ? TrackSchema.parse(existing) : candidate;
    if (!existing) tx.create(trackRef, track);
    tx.set(summaryRef, trackSummary(track));
    // The index only links exact recordings. Do not promote a fuzzy match.
    if (sameRecording(input, track)) {
      const second = Math.round(track.durationInSeconds);
      tx.set(recordingRef(input), { ["s" + second]: trackId }, { merge: true });
    }
    return { id: trackId, data: track };
  });
}
