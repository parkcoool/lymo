import { setTimeout as wait } from "node:timers/promises";

import type { TrackSearch } from "@lymo/schemas/functions";
import { z } from "genkit";

import { ai } from "@/config";
import { isDemoFunctionsEmulator } from "@/config/firebaseRuntime";
import { documentKey } from "@/shared/http/callable";
import { readJsonResponse } from "@/shared/http/readJsonResponse";
import parseLyrics from "@/shared/utils/parseLyrics";
import { createTrackScorer } from "@/shared/utils/trackMatch";

export const SearchLRCLibInputSchema = z.object({
  title: z.string().describe("The title of the song"),
  artist: z.string().describe("The artist search term"),
  artists: z.array(z.string()).min(1).max(50).optional().describe("All credited artists for ranking"),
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
  name: z.string().trim().min(1).max(500),
  artistName: z.string().trim().min(1).max(500),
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
  async ({ title, artist, artists, duration }) => {
    if (isDemoFunctionsEmulator) return null;

    const candidates = await fetchCandidates(title, artist);
    return chooseSyncedLyrics(candidates, { title, artist, artists, duration });
  }
);

class TemporaryFailure extends Error {}

async function fetchPage(url: URL) {
  const response = await fetch(url, {
    headers: { "User-Agent": "Lymo (com.parkcool.lymoapp)" },
    signal: AbortSignal.timeout(3_000),
    redirect: "error",
  });
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status >= 500 || response.status === 408) throw new TemporaryFailure();
    throw new Error(`LRCLib search failed: ${response.status}`);
  }
  return readJsonResponse(response, MAX_RESPONSE_BYTES);
}

async function fetchCandidates(title: string, artist: string) {
  const url = new URL("https://lrclib.net/api/search");
  url.search = new URLSearchParams({ track_name: title, artist_name: artist }).toString();
  try {
    return await fetchPage(url);
  } catch (error) {
    // Retry transient failures once on the server. A second failure can still use
    // the existing app's localized message instead of an opaque internal error.
    if (!(error instanceof TemporaryFailure || error instanceof TypeError ||
      (error instanceof Error && error.name === "TimeoutError"))) throw error;
    await wait(250);
    return fetchPage(url);
  }
}

function label(value: string) {
  return value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}

function validatedLines(text: string, duration: number) {
  const lyrics = parseLyrics(text, duration);
  if (lyrics.length === 0 || lyrics.length > 300) return null;
  if (lyrics.reduce((total, line) => total + line.text.length, 0) > 18_000) return null;
  return lyrics;
}

// With no independent catalog match, keep all credits and version labels intact.
// Neither a fuzzy title match nor the untrusted phone input can populate a public track.
export function chooseDirectTrack(candidates: unknown, input: TrackSearch) {
  if (!Array.isArray(candidates) || candidates.length > 500) throw new Error("Unexpected LRCLib search response");
  const title = label(input.title);
  const artist = label(input.artist);
  const exact = candidates.flatMap(item => {
    const parsed = CandidateSchema.safeParse(item);
    if (!parsed.success) return [];
    const c = parsed.data;
    if (label(c.name) !== title || label(c.artistName) !== artist ||
        c.name.length > 200 || c.artistName.length > 200 || c.albumName.length > 500 ||
        c.duration < 1 || c.duration > 3600 || Math.abs(c.duration - input.durationInSeconds) > 2) return [];
    if (!c.syncedLyrics || c.syncedLyrics.length > 40_000) return [];
    const album = c.albumName.trim();
    return [{ ...c, text: c.syncedLyrics, album: album && label(album) !== "null" ? album : null }];
  });
  const difference = (seconds: number) => Math.abs(input.durationInSeconds - seconds);
  exact.sort((a, b) => difference(a.duration) - difference(b.duration) ||
    Number(!!b.album) - Number(!!a.album) || a.duration - b.duration);
  for (const result of exact) {
    const duration = Math.round(result.duration);
    const lyrics = validatedLines(result.text, duration);
    if (!lyrics) continue;
    return {
      id: "lrclib-" + documentKey(title, artist, duration),
      fields: {
        title: result.name,
        artists: [result.artistName],
        album: result.album,
        albumArt: "",
        publishedAt: null,
        durationInSeconds: duration,
      },
      lyrics,
    };
  }
  return null;
}

export async function searchDirectTrack(input: TrackSearch) {
  if (isDemoFunctionsEmulator) return null;
  return chooseDirectTrack(await fetchCandidates(input.title, input.artist), input);
}

export function chooseSyncedLyrics(candidates: unknown, input: z.infer<typeof SearchLRCLibInputSchema>) {
  if (!Array.isArray(candidates) || candidates.length > 500) {
    throw new Error("Unexpected LRCLib search response");
  }

  const { title, artist, duration } = input;
  const scoreTrack = createTrackScorer({ title, artist, durationInSeconds: duration }, 2, input.artists);
  const ranked = candidates.flatMap((item) => {
    const parsed = CandidateSchema.safeParse(item);
    if (!parsed.success) return [];
    const candidate = parsed.data;
    const text = candidate.syncedLyrics;
    if (!text || text.length > 40_000) return [];

    const score = scoreTrack(candidate.name, candidate.artistName, candidate.duration);
    return score < 0 ? [] : [{ candidate, text, score }];
  });
  ranked.sort((a, b) => b.score - a.score);

  for (const { candidate, text } of ranked) {
    const lyrics = validatedLines(text, duration);
    if (!lyrics) continue;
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
