import { Track } from "@lymo/schemas/doc";
import admin from "firebase-admin";
import { DocumentReference } from "firebase-admin/firestore";

import { trackSummary } from "./trackSummary";

export async function createTrackDoc(trackId: string, candidate: Track) {
  const db = admin.firestore();
  const trackRef = db.collection("tracks").doc(trackId) as DocumentReference<Track>;
  const summaryRef = db.collection("trackSummaries").doc(trackId);

  return db.runTransaction(async (tx) => {
    const existing = (await tx.get(trackRef)).data();
    const track = existing ?? candidate;
    if (!existing) tx.create(trackRef, track);
    tx.set(summaryRef, trackSummary(track));
    return track;
  });
}
