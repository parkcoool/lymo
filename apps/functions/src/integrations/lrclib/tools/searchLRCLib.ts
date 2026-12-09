import { z } from "genkit";

import { ai } from "@/config";
import { isDemoFunctionsEmulator } from "@/config/firebaseRuntime";
import { readJsonResponse } from "@/shared/http/readJsonResponse";
import parseLyrics from "@/shared/utils/parseLyrics";

export const SearchLRCLibInputSchema = z.object({
  title: z.string().describe("The title of the song"),
  artist: z.string().describe("The artist of the song"),
  duration: z.number().describe("The duration of the song in seconds"),
});

export const SearchLRCLibOutputSchema = z
  .object({
    lyrics: z.array(
      z.object({
        start: z.number().describe("The start time of the sentence in seconds"),
        end: z.number().describe("The end time of the sentence in seconds"),
        text: z.string().describe("The text of the sentence"),
      })
    ),
    title: z.string().describe("The title of the song"),
    artist: z.string().describe("The artist of the song"),
    album: z.string().describe("The album of the song"),
    duration: z.number().describe("The duration of the song in seconds"),
  })
  .nullable();

const CandidateSchema = z.object({
  name: z.string(),
  artistName: z.string(),
  albumName: z.string(),
  duration: z.number().finite(),
  syncedLyrics: z.string().nullable(),
});
const MAX_RESPONSE_BYTES = 1_000_000;

export const searchLRCLib = ai.defineTool(
  {
    name: "searchLRCLib",
    inputSchema: SearchLRCLibInputSchema,
    outputSchema: SearchLRCLibOutputSchema,
    description:
      "Fetch the lyrics, title, artist and album of a song given its title, artist and duration in seconds from LRCLib",
  },
  async ({ title, artist, duration }) => {
    if (isDemoFunctionsEmulator) return null;

    const url = new URL("https://lrclib.net/api/search");
    url.search = new URLSearchParams({ track_name: title, artist_name: artist }).toString();
    const response = await fetch(url, { signal: AbortSignal.timeout(2500), redirect: "error" });
    if (!response.ok) throw new Error(`LRCLib search failed: ${response.status}`);

    const candidates = await readJsonResponse(response, MAX_RESPONSE_BYTES);
    if (!Array.isArray(candidates) || candidates.length > 500) {
      throw new Error("Unexpected LRCLib search response");
    }

    for (const item of candidates) {
      const parsed = CandidateSchema.safeParse(item);
      if (!parsed.success) continue;

      const candidate = parsed.data;
      if (Math.abs(candidate.duration - duration) > 2) continue;
      const { syncedLyrics: lyricsString } = candidate;
      if (typeof lyricsString !== "string" || lyricsString.length > 40_000) continue;
      const lyrics = parseLyrics(lyricsString, duration);
      if (lyrics.length === 0 || lyrics.length > 300) continue;
      if (lyrics.reduce((total, line) => total + line.text.length, 0) > 18_000) continue;
      return {
        lyrics,
        title: candidate.name,
        artist: candidate.artistName,
        album: candidate.albumName,
        duration: candidate.duration,
      };
    }
    return null;
  }
);
