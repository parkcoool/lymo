import { z } from "genkit";

import { ai } from "@/config";
import { isDemoFunctionsEmulator } from "@/config/firebaseRuntime";
import { searchTracks, SpotifyCandidate } from "@/integrations/spotify/client";
import calculateSimilarity from "@/shared/utils/calculateSimilarity";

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

export const searchSpotify = ai.defineTool(
  {
    name: "searchSpotify",
    inputSchema: SearchSpotifyInputSchema,
    outputSchema: SearchSpotifyOutputSchema,
    description: "Fetch track metadata from Spotify",
  },
  async (input) => {
    if (isDemoFunctionsEmulator) return null;

    const tracks = await searchTracks(`${input.title} ${input.artist}`);
    const match = chooseSpotifyTrack(tracks, input);
    if (!match) return null;

    return {
      id: match.external_ids.isrc ?? match.id,
      title: match.name,
      artists: match.artists.map((artist) => artist.name),
      album: match.album.name || null,
      albumArt: match.album.images[0]?.url ?? "",
      publishedAt: match.album.release_date ?? null,
      durationInSeconds: Math.floor(match.duration_ms / 1000),
    };
  }
);

const NON_NAME_CHARACTERS = new RegExp("[^\\p{L}\\p{N}]+", "gu");

function normalize(text: string) {
  const canonical = text.normalize("NFKC").toLowerCase().trim();
  return canonical.replace(NON_NAME_CHARACTERS, " ").trim() || canonical;
}

export function chooseSpotifyTrack(
  tracks: SpotifyCandidate[],
  query: z.infer<typeof SearchSpotifyInputSchema>
) {
  const title = normalize(query.title);
  const artist = normalize(query.artist);
  const tolerance = Math.min(12, Math.max(4, query.durationInSeconds * 0.05));
  let best: SpotifyCandidate | null = null;
  let bestScore = -1;
  for (const track of tracks) {
    const durationDifference = Math.abs(track.duration_ms / 1000 - query.durationInSeconds);
    if (durationDifference > tolerance) continue;

    const normalizedName = normalize(track.name);
    const simpleName = normalize(track.name.replace(/\s+[([][^)\]]+[)\]]$/, ""));
    const titleScore = Math.max(
      calculateSimilarity(normalizedName, title),
      simpleName ? calculateSimilarity(simpleName, title) * 0.92 : 0
    );
    const artistScore = Math.max(0, ...track.artists.map(({ name }) => {
      const candidate = normalize(name);
      return candidate && ` ${artist} `.includes(` ${candidate} `)
        ? 1
        : calculateSimilarity(candidate, artist);
    }));

    if (titleScore < 0.72 || artistScore < 0.7) continue;
    const score = titleScore * 0.5 + artistScore * 0.3 + (1 - durationDifference / tolerance) * 0.2;
    if (score > bestScore) {
      best = track;
      bestScore = score;
    }
  }
  return best;
}
