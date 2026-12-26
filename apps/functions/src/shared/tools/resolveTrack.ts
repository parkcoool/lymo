import { TrackSummarySchema } from "@lymo/schemas/doc";
import { TrackIdSchema, type TrackSearch } from "@lymo/schemas/functions";
import admin from "firebase-admin";
import { logger } from "firebase-functions";

import { getTrackDoc } from "./getTrackDoc";
import { indexedRecording, type IndexResult, nearbySeconds, providerSearch, recordingScorer } from "./recordingIndex";

const fields = TrackSummarySchema.pick({ title: true, artists: true, durationInSeconds: true });

// A cache miss may mean the media player rounded the same track differently.
// Project only identifying fields from the source documents. A denormalized
// home summary can still be stale when this request arrives.
async function existingRecording(input: TrackSearch, indexed: IndexResult) {
  const tiedRank = indexed?.kind === "tie" ? indexed.rank : 0;
  const seconds = nearbySeconds(input.durationInSeconds);
  // A case-sensitive title search alone can omit the better legacy recording.
  // Limit both server-side queries and combine their candidates before ranking.
  const recordings = () => admin.firestore().collection("tracks").where("durationInSeconds", "in", seconds)
    .select("title", "artists", "durationInSeconds");
  const [matches, credited] = await Promise.all([
    recordings().where("title", "==", input.title).limit(12).get(),
    recordings().where("artists", "array-contains", input.artist).limit(12).get(),
  ]);
  const score = recordingScorer(input);
  const ranks = new Map<string, number>();
  for (const doc of [...matches.docs, ...credited.docs]) {
    if (ranks.has(doc.id)) continue;
    const parsed = fields.safeParse(doc.data());
    if (!parsed.success || !TrackIdSchema.safeParse(doc.id).success) continue;
    const { title, artists, durationInSeconds } = parsed.data;
    const rank = score(title, artists, durationInSeconds);
    if (rank >= 1 && rank > tiedRank) ranks.set(doc.id, rank);
  }
  // Recheck the body before reuse in case it was deleted or changed during lookup.
  // Keep any verified index match in contention if a higher-ranked body is invalid.
  const known = indexed?.kind === "match" ? indexed : null;
  if (known) ranks.delete(known.id);
  let best = known ? { id: known.id, data: known.data } : null;
  let bestRank = known?.rank ?? tiedRank;
  for (const [trackId, estimated] of [...ranks].sort((a, b) => b[1] - a[1])) {
    if (estimated < bestRank) break;
    const stored = await getTrackDoc({ trackId });
    if (!stored) continue;
    const { title, artists, durationInSeconds } = stored.data;
    const rank = score(title, artists, durationInSeconds);
    if (rank < 1 || rank < bestRank) continue;
    best = rank === bestRank ? null : stored;
    bestRank = rank;
    if (!best && bestRank === 2) return null;
  }
  return best;
}

export async function findRecording(input: TrackSearch) {
  const indexed = await indexedRecording(input);
  if (indexed?.kind === "overflow") return null;
  if (indexed?.kind === "match" && indexed.rank === 2) return { id: indexed.id, data: indexed.data };
  // A legacy track may match more closely than either tied recording.
  return existingRecording(input, indexed);
}

export async function resolveTrack(input: TrackSearch) {
  const stored = await findRecording(input);
  if (stored) return { stored, metadata: null };

  // A normal empty result and an outage have different meanings. In particular,
  // a provider's 403 is not an authorization failure for the signed-in listener.
  const { searchSpotify } = await import("@/integrations/spotify/index.js");
  const { SpotifyUnavailable } = await import("@/integrations/spotify/client.js");
  const metadata = await searchSpotify(input).catch((error: unknown) => {
    const status = error instanceof SpotifyUnavailable ? error.status : undefined;
    if (status !== 0) logger.warn("Spotify catalog unavailable", { status: status ?? "unknown" });
    return undefined;
  });
  if (!metadata) return { metadata, stored: null };
  const byId = await getTrackDoc({ trackId: metadata.id });
  if (byId) return { metadata, stored: byId };
  // The catalog can correct the player's title, artist or duration. Recheck
  // before fetching lyrics so recovery does not create a second public track.
  const verified = providerSearch(metadata);
  const changed = input.title !== verified.title || input.artist !== verified.artist ||
    input.durationInSeconds !== verified.durationInSeconds;
  return { metadata, stored: changed ? await findRecording(verified) : null };
}
