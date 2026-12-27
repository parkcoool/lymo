import { TrackSchema, type Track } from "@lymo/schemas/doc";
import { ERROR_CODES } from "@lymo/schemas/error";
import admin from "firebase-admin";

import KnownError from "@/shared/errors/KnownError";
import { documentKey } from "@/shared/http/callable";
import { canFollowRecording } from "@/shared/utils/lyricTiming";
import { orderedRecording } from "@/shared/utils/trackMatch";

import { indexedRecording, matchesProvider, preservesMatch, providerSearch, recordingRef } from "./recordingIndex";
import { trackSummary } from "./trackSummary";

export async function createTrackDoc(trackId: string, candidate: Track, playerSeconds?: number) {
  const input = providerSearch(candidate);
  const reusable = (track: Track) => playerSeconds === undefined ||
    preservesMatch(input, playerSeconds, track);
  const db = admin.firestore();
  const timed = candidate.lyricsTiming !== "plain";
  if (timed && !canFollowRecording(trackId, candidate)) throw new KnownError(ERROR_CODES.LYRICS_NOT_FOUND);

  return db.runTransaction(async (tx) => {
    const indexed = timed ? await indexedRecording(input, tx) : null;
    if (indexed?.kind === "match" && reusable(indexed.data)) return { id: indexed.id, data: indexed.data };
    const lookup = async (id: string) => {
      const ref = db.collection("tracks").doc(id);
      const existing = (await tx.get(ref)).data();
      const parsed = TrackSchema.safeParse(existing ?? candidate);
      return { ref, existing, parsed };
    };
    let slot = await lookup(trackId);
    // Old provider IDs can already carry unusable timing or a different
    // edition. Preserve the original, its favorites and all published stories.
    // Concurrent repairs must converge on the same new ID.
    if (timed && slot.existing && (!slot.parsed.success || !matchesProvider(trackId, input, slot.parsed.data))) {
      slot = await lookup("timed-" + documentKey(trackId, orderedRecording(input), input.durationInSeconds));
    }
    const { ref, existing, parsed } = slot;
    if (!parsed.success) throw new KnownError(ERROR_CODES.TRACK_LOOKUP_FAILED);
    const track = parsed.data;
    if (!reusable(track) || (timed && existing && !matchesProvider(ref.id, input, track))) {
      throw new KnownError(ERROR_CODES.EXTERNAL_TRACK_NOT_FOUND);
    }
    if (!existing) tx.create(ref, track);
    tx.set(db.collection("trackSummaries").doc(ref.id), trackSummary(track));
    if (track.lyricsTiming === "plain") return { id: ref.id, data: track };
    // Index the provider's verified fields, never the raw player query.
    const second = Math.round(track.durationInSeconds);
    // Two recordings can share a duration and credits but swap guest roles.
    tx.set(recordingRef(providerSearch(track)), { [`s${second}_${ref.id}`]: ref.id }, { merge: true });
    return { id: ref.id, data: track };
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
