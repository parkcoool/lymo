import { TrackSummarySchema } from "@lymo/schemas/doc";
import { TrackIdSchema, type TrackSearch } from "@lymo/schemas/functions";
import admin from "firebase-admin";
import { logger } from "firebase-functions";

import { createTrackScorer } from "@/shared/utils/trackMatch";

import { getTrackDoc } from "./getTrackDoc";

const fields = TrackSummarySchema.pick({ title: true, artists: true, durationInSeconds: true });

// A cache miss may mean the media player rounded the same track differently.
// Check the full document before reusing a summary. Never issue an unbounded catalog scan.
export async function existingRecording(input: TrackSearch, titleKey = input.title) {
  const matches = await admin.firestore().collection("trackSummaries")
    .where("title", "==", titleKey).limit(12).get();
  const score = createTrackScorer(input, 2);
  const candidates = matches.docs.flatMap(doc => {
    const parsed = fields.safeParse(doc.data());
    if (!parsed.success || !TrackIdSchema.safeParse(doc.id).success) return [];
    const { title, artists, durationInSeconds } = parsed.data;
    const rank = score(title, artists, durationInSeconds);
    return rank >= 1 ? [{ id: doc.id, rank }] : [];
  });
  candidates.sort((a, b) => b.rank - a.rank);
  const best = candidates[0];
  if (!best || candidates[1]?.rank === best.rank) return null;
  const stored = await getTrackDoc({ trackId: best.id });
  if (!stored) return null;
  const { title, artists, durationInSeconds } = stored.data;
  return score(title, artists, durationInSeconds) >= 1 ? stored : null;
}

export async function resolveTrack(input: TrackSearch) {
  const stored = await existingRecording(input);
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
  return { metadata, stored: metadata ? await getTrackDoc({ trackId: metadata.id }) : null };
}
