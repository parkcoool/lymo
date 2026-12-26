import type { TrackSearch } from "@lymo/schemas/functions";
import admin from "firebase-admin";

import { documentKey } from "@/shared/http/callable";

export async function getRetrieveTrackCacheDoc(input: TrackSearch): Promise<string | null> {
  const cache = admin.firestore().collection("retrieveTrackCaches");
  const key = documentKey(input.title, input.artist, input.durationInSeconds);
  const direct = (await cache.doc(key).get()).data();
  if (direct && typeof direct.trackId === "string") return direct.trackId;

  // Old installations populated the same collection with random document IDs.
  const legacy = await cache
    .where("title", "==", input.title)
    .where("artist", "==", input.artist)
    .where("durationInSeconds", "==", input.durationInSeconds)
    .limit(1).get();
  const id = legacy.docs[0]?.data().trackId;
  return typeof id === "string" ? id : null;
}
