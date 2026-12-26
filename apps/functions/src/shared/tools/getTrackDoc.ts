import { TrackSchema, type Track } from "@lymo/schemas/doc";
import { TrackIdSchema, type RetrieveTrackInput } from "@lymo/schemas/functions";
import admin from "firebase-admin";

import { matchingSymbolCredits } from "@/shared/utils/trackMatch";

import { getRetrieveTrackCacheDoc } from "./getRetrieveTrackCacheDoc";

export async function getTrackDoc(input: RetrieveTrackInput): Promise<{ id: string; data: Track } | null> {
  const trackId = "trackId" in input ? input.trackId : await getRetrieveTrackCacheDoc(input);
  if (!trackId || !TrackIdSchema.safeParse(trackId).success) return null;

  const snapshot = await admin.firestore().collection("tracks").doc(trackId).get();
  if (!snapshot.exists) return null;
  const parsed = TrackSchema.safeParse(snapshot.data());
  if (!parsed.success) return null;
  // Older cache rows can predate full symbol-credit checks.
  if (!("trackId" in input) && !matchingSymbolCredits(input, parsed.data.title, parsed.data.artists)) return null;
  return { id: snapshot.id, data: parsed.data };
}
