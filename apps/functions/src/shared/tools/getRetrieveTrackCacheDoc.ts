import type { Track } from "@lymo/schemas/doc";
import type { TrackSearch } from "@lymo/schemas/functions";
import admin from "firebase-admin";

import { documentKey } from "@/shared/http/callable";

export async function getRetrieveTrackCacheDoc(input: TrackSearch): Promise<string | null> {
  return (await getCachedRecording(input))?.trackId ?? null;
}

// Bind a verified alternate spelling to the exact recording it resolved to.
// Changing a title, credit, duration or target invalidates this hint.
export function spellingKey(input: TrackSearch, trackId: string, track: Track) {
  return documentKey("spelling-1", input.title, input.artist, input.durationInSeconds,
    trackId, track.title, track.durationInSeconds, ...track.artists);
}

export async function getCachedRecording(input: TrackSearch) {
  const cache = admin.firestore().collection("retrieveTrackCaches");
  const key = documentKey(input.title, input.artist, input.durationInSeconds);
  const direct = (await cache.doc(key).get()).data();
  if (direct && typeof direct.trackId === "string") {
    return { trackId: direct.trackId, spelling: direct.spelling };
  }

  // Old installations populated the same collection with random document IDs.
  const legacy = await cache
    .where("title", "==", input.title)
    .where("artist", "==", input.artist)
    .where("durationInSeconds", "==", input.durationInSeconds)
    .limit(1).get();
  const id = legacy.docs[0]?.data().trackId;
  return typeof id === "string" ? { trackId: id, spelling: undefined } : null;
}
