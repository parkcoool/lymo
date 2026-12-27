import { TrackSchema, type Track } from "@lymo/schemas/doc";
import { TrackIdSchema, type TrackSearch } from "@lymo/schemas/functions";
import admin from "firebase-admin";
import type { Transaction } from "firebase-admin/firestore";

import { documentKey } from "@/shared/http/callable";
import { canFollowRecording } from "@/shared/utils/lyricTiming";
import { createTrackScorer, hasFeaturedArtist, orderedRecording, recordingIdentity } from "@/shared/utils/trackMatch";

export function recordingLabel(value: string) {
  return value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}

export function recordingRef(input: TrackSearch) {
  const key = documentKey(...recordingIdentity(input));
  return admin.firestore().collection("recordingKeys").doc(key);
}

export function nearbySeconds(duration: number) {
  const seconds: number[] = [];
  for (let n = Math.ceil(duration - 2); n <= duration + 2; n++) {
    if (n > 0) seconds.push(n);
  }
  return seconds.sort((a, b) => Math.abs(a - duration) - Math.abs(b - duration));
}

export function providerSearch(track: Pick<Track, "title" | "artists" | "durationInSeconds">): TrackSearch {
  return { title: track.title, artist: track.artists.join(", "), durationInSeconds: track.durationInSeconds };
}

export function preservesMatch(verified: TrackSearch, playerSeconds: number, stored: Track) {
  return Math.abs(stored.durationInSeconds - playerSeconds) <= 2 &&
    orderedRecording(verified) === orderedRecording(providerSearch(stored));
}

export function matchesProvider(id: string, verified: TrackSearch, stored: Track) {
  return canFollowRecording(id, stored) && preservesMatch(verified, verified.durationInSeconds, stored);
}

// A single label can be free-form ("A x B"). Parse such credits the same
// way whichever provider returned first, without relaxing title matching.
export function recordingScorer(input: TrackSearch) {
  const score = createTrackScorer(input, 2, undefined, true);
  return (title: string, artists: string[], duration: number) => {
    const official = score(title, artists, duration);
    if (official >= 1 || artists.length !== 1) return official;
    // A credit in the artist field can move to the title and vice versa.
    // A comma alone is not evidence that an official band is two people.
    // A leading or trailing X next to punctuation may be part of a name.
    const joinedCredit = !/[,;、&]/u.test(artists[0]) && /\s(?:x|×)\s/iu.test(artists[0]) &&
      hasFeaturedArtist(input.title);
    if (!joinedCredit && !hasFeaturedArtist(artists[0]) && !hasFeaturedArtist(input.artist) &&
      !/[,;、]| (?:&|x|×) /iu.test(input.artist)) return official;
    return Math.max(official, score(title, artists[0], duration));
  };
}

type RankedTrack = { id: string; data: Track; rank: number };
export type IndexResult = ({ kind: "match" } & RankedTrack)
  | { kind: "tie"; rank: number }
  | { kind: "overflow" }
  | null;

// Private index shared by both providers. Reads inside the creation transaction
// also protect the initially missing key against concurrent first writers.
export async function indexedRecording(input: TrackSearch, transaction?: Transaction): Promise<IndexResult> {
  const ref = recordingRef(input);
  const data = (await (transaction ? transaction.get(ref) : ref.get())).data();
  if (!data) return null;
  const seconds = new Set(nearbySeconds(input.durationInSeconds).map(n => "s" + n));
  const ids = new Set(Object.entries(data).filter(([key]) => seconds.has(key.split("_", 1)[0]))
    .map(([, value]) => value));
  if (ids.size > 12) return { kind: "overflow" };
  const score = recordingScorer(input);
  const matches: RankedTrack[] = [];
  for (const id of ids) {
    if (!TrackIdSchema.safeParse(id).success) continue;
    const doc = admin.firestore().collection("tracks").doc(id);
    const snapshot = await (transaction ? transaction.get(doc) : doc.get());
    const parsed = TrackSchema.safeParse(snapshot.data());
    if (!parsed.success || !canFollowRecording(id, parsed.data)) continue;
    const track = parsed.data;
    const rank = score(track.title, track.artists, track.durationInSeconds);
    if (rank >= 1) matches.push({ id: doc.id, data: track, rank });
  }
  matches.sort((a, b) => b.rank - a.rank);
  const best = matches[0];
  if (!best) return null;
  return best.rank === matches[1]?.rank ? { kind: "tie", rank: best.rank } : { kind: "match", ...best };
}
