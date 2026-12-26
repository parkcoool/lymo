import { TrackSummarySchema } from "@lymo/schemas/doc";
import { TrackIdSchema, type TrackSearch } from "@lymo/schemas/functions";
import admin from "firebase-admin";
import { logger } from "firebase-functions";

import { getTrackDoc } from "./getTrackDoc";
import { indexedRecording, nearbySeconds, providerSearch, recordingScorer } from "./recordingIndex";

const fields = TrackSummarySchema.pick({ title: true, artists: true, durationInSeconds: true });

// A cache miss may mean the media player rounded the same track differently.
// Check the full document before reusing a summary. Never issue an unbounded catalog scan.
async function existingRecording(input: TrackSearch, tiedRank = 0) {
  const seconds = nearbySeconds(input.durationInSeconds);
  const matches = await admin.firestore().collection("trackSummaries")
    .where("durationInSeconds", "in", seconds).where("title", "==", input.title).limit(12).get();
  const score = recordingScorer(input);
  const rankCandidates = (docs: typeof matches.docs) => docs.flatMap(doc => {
    const parsed = fields.safeParse(doc.data());
    if (!parsed.success || !TrackIdSchema.safeParse(doc.id).success) return [];
    const { title, artists, durationInSeconds } = parsed.data;
    const rank = score(title, artists, durationInSeconds);
    return rank >= 1 && rank > tiedRank ? [{ id: doc.id, rank }] : [];
  });
  let candidates = rankCandidates(matches.docs);
  if (!candidates.length || matches.docs.length === 12) {
    // A popular title can have more than a page of results. Search by artist
    // and length too, including legacy records whose title differs in casing.
    const credited = await admin.firestore().collection("trackSummaries")
      .where("artists", "array-contains", input.artist)
      .where("durationInSeconds", "in", seconds).limit(12).get();
    const seen = new Set(candidates.map(row => row.id));
    candidates = candidates.concat(rankCandidates(credited.docs).filter(row => !seen.has(row.id)));
  }
  candidates.sort((a, b) => b.rank - a.rank);
  const best = candidates[0];
  if (!best || candidates[1]?.rank === best.rank) return null;
  const stored = await getTrackDoc({ trackId: best.id });
  if (!stored) return null;
  const { title, artists, durationInSeconds } = stored.data;
  const verifiedRank = score(title, artists, durationInSeconds);
  return verifiedRank >= 1 && verifiedRank > tiedRank ? stored : null;
}

export async function findRecording(input: TrackSearch) {
  const indexed = await indexedRecording(input);
  if (indexed?.id) return { id: indexed.id, data: indexed.data };
  // Older summaries can contain a better match than either tied recording.
  return existingRecording(input, indexed?.tiedRank);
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
