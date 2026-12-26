import { TrackSchema, type Track } from "@lymo/schemas/doc";
import { RetrieveTrackInputSchema, type RetrieveTrackInput } from "@lymo/schemas/functions";
import admin from "firebase-admin";

import { getRetrieveTrackCacheDoc } from "./getRetrieveTrackCacheDoc";

export async function getTrackDoc(input: RetrieveTrackInput): Promise<{ id: string; data: Track } | null> {
  const trackId = "trackId" in input ? input.trackId : await getRetrieveTrackCacheDoc(input);
  if (!trackId || !RetrieveTrackInputSchema.safeParse({ trackId }).success) return null;

  const snapshot = await admin.firestore().collection("tracks").doc(trackId).get();
  if (!snapshot.exists) return null;
  return { id: snapshot.id, data: TrackSchema.parse(snapshot.data()) };
}
