import { TrackSchema, type Track } from "@lymo/schemas/doc";
import { TrackIdSchema, type TrackSearch } from "@lymo/schemas/functions";
import admin from "firebase-admin";
import type { Transaction } from "firebase-admin/firestore";

import { documentKey } from "@/shared/http/callable";
import { createTrackScorer } from "@/shared/utils/trackMatch";

export function recordingLabel(value: string) {
  return value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}

export function recordingRef(input: TrackSearch) {
  const key = documentKey(recordingLabel(input.title), recordingLabel(input.artist));
  return admin.firestore().collection("recordingKeys").doc(key);
}

export function nearbySeconds(duration: number) {
  const seconds: number[] = [];
  for (let n = Math.ceil(duration - 2); n <= duration + 2; n++) {
    if (n > 0) seconds.push(n);
  }
  return seconds.sort((a, b) => Math.abs(a - duration) - Math.abs(b - duration));
}

export function sameRecording(input: TrackSearch, track: Pick<Track, "title" | "artists" | "durationInSeconds">) {
  return createTrackScorer(input, 2)(track.title, track.artists, track.durationInSeconds) >= 1;
}

// Private index shared by both providers. Reads inside the creation transaction
// also protect the initially missing key against concurrent first writers.
export async function indexedRecording(input: TrackSearch, transaction?: Transaction) {
  const ref = recordingRef(input);
  const data = (await (transaction ? transaction.get(ref) : ref.get())).data();
  if (!data) return null;
  const ids = new Set(nearbySeconds(input.durationInSeconds).map(n => data["s" + n]));
  for (const id of ids) {
    if (!TrackIdSchema.safeParse(id).success) continue;
    const doc = admin.firestore().collection("tracks").doc(id);
    const snapshot = await (transaction ? transaction.get(doc) : doc.get());
    const parsed = TrackSchema.safeParse(snapshot.data());
    if (parsed.success && sameRecording(input, parsed.data)) return { id: doc.id, data: parsed.data };
  }
  return null;
}
