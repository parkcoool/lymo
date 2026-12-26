import { TrackSummarySchema } from "@lymo/schemas/doc";
import { TrackIdSchema, type TrackSearch } from "@lymo/schemas/functions";
import admin from "firebase-admin";
import { logger } from "firebase-functions";

import { getTrackDoc } from "./getTrackDoc";
import { indexedRecording, type IndexResult, nearbySeconds, providerSearch, recordingScorer } from "./recordingIndex";

const fields = TrackSummarySchema.pick({ title: true, artists: true, durationInSeconds: true });

// A cache miss may mean the media player rounded the same track differently.
// Check the full document before reusing a summary. Never issue an unbounded catalog scan.
async function existingRecording(input: TrackSearch, indexed: IndexResult) {
  const tiedRank = indexed?.kind === "tie" ? indexed.rank : 0;
  const seconds = nearbySeconds(input.durationInSeconds);
  // A case-sensitive title search alone can omit the better legacy recording.
  // Limit both server-side queries and combine their candidates before ranking.
  const summaries = () => admin.firestore().collection("trackSummaries").where("durationInSeconds", "in", seconds);
  const [matches, credited] = await Promise.all([
    summaries().where("title", "==", input.title).limit(12).get(),
    summaries().where("artists", "array-contains", input.artist).limit(12).get(),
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
  if (indexed?.kind === "match") ranks.set(indexed.id, indexed.rank);
  const candidates = Array.from(ranks, ([id, rank]) => ({ id, rank })).sort((a, b) => b.rank - a.rank);
  const best = candidates[0];
  if (!best || candidates[1]?.rank === best.rank) return null;
  if (indexed?.kind === "match" && indexed.id === best.id) return { id: indexed.id, data: indexed.data };
  const stored = await getTrackDoc({ trackId: best.id });
  if (!stored) return null;
  const { title, artists, durationInSeconds } = stored.data;
  const verifiedRank = score(title, artists, durationInSeconds);
  return verifiedRank >= 1 && verifiedRank > tiedRank ? stored : null;
}

export async function findRecording(input: TrackSearch) {
  const indexed = await indexedRecording(input);
  if (indexed?.kind === "overflow") return null;
  if (indexed?.kind === "match" && indexed.rank === 2) return { id: indexed.id, data: indexed.data };
  // Older summaries can contain a better match than either tied recording.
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
