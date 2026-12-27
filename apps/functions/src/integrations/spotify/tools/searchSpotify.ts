import { TrackIdSchema } from "@lymo/schemas/functions";
import { z } from "zod";

import { isDemoFunctionsEmulator } from "@/config/firebaseRuntime";
import { searchTracks, SpotifyCandidate } from "@/integrations/spotify/client";
import { catalogTolerance, createTrackScorer, orderedRecording } from "@/shared/utils/trackMatch";

export const SearchSpotifyInputSchema = z.object({
  title: z.string().describe("The title of the song"),
  artist: z.string().describe("The artist of the song"),
  durationInSeconds: z.number().describe("The duration of the song in seconds"),
});

export const SearchSpotifyOutputSchema = z
  .object({
    id: z.string().describe("The ID of the song"),
    title: z.string().describe("The title of the song"),
    artists: z.string().array().describe("The artists of the song"),
    album: z.string().nullable().describe("The album of the song"),
    albumArt: z.string().describe("The cover URL of the song"),
    publishedAt: z.string().describe("The published date of the song").nullable(),
    durationInSeconds: z.number().describe("The duration of the song in seconds"),
  })
  .nullable();

export async function searchSpotify(input: z.infer<typeof SearchSpotifyInputSchema>) {
  if (isDemoFunctionsEmulator) return null;

  const tracks = await searchTracks(`${input.title} ${input.artist}`);
  const match = chooseSpotifyTrack(tracks, input);
  if (!match) return null;

  return {
    id: spotifyTrackId(match),
    title: match.name,
    artists: match.artists.map((artist) => artist.name),
    album: match.album.name || null,
    albumArt: match.album.images[0]?.url ?? "",
    publishedAt: match.album.release_date ?? null,
    durationInSeconds: Math.floor(match.duration_ms / 1000),
  };
}

export function spotifyTrackId(track: SpotifyCandidate) {
  const isrc = TrackIdSchema.safeParse(track.external_ids?.isrc);
  return isrc.success ? isrc.data : track.id;
}

export function chooseSpotifyTrack(
  tracks: SpotifyCandidate[],
  query: z.infer<typeof SearchSpotifyInputSchema>
) {
  const tolerance = catalogTolerance(query.durationInSeconds);
  const scoreTrack = createTrackScorer(query, tolerance);
  const identity = (track: SpotifyCandidate) => orderedRecording({
    title: track.name, artist: track.artists.map(({ name }) => name),
  });
  let best: SpotifyCandidate | null = null;
  let bestScore = -1;
  let ambiguous = false;
  for (const track of tracks) {
    const score = scoreTrack(track.name, track.artists.map(({ name }) => name), track.duration_ms / 1000);
    if (score > bestScore) {
      best = track;
      bestScore = score;
      ambiguous = false;
    } else if (best && score === bestScore && identity(best) !== identity(track)) {
      ambiguous = true;
    }
  }
  return ambiguous ? null : best;
}
