import { setTimeout as wait } from "node:timers/promises";

import { ERROR_CODES } from "@lymo/schemas/error";
import type { CatalogItem, TrackSearch } from "@lymo/schemas/functions";
import { z } from "zod";

import { isDemoFunctionsEmulator } from "@/config/firebaseRuntime";
import KnownError from "@/shared/errors/KnownError";
import { documentKey } from "@/shared/http/callable";
import { readJsonResponse } from "@/shared/http/readJsonResponse";
import { recordingLabel as label, recordingScorer } from "@/shared/tools/recordingIndex";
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
  id: z.number().int().positive().safe().optional(),
  name: z.string().trim().min(1).max(500),
  artistName: z.string().trim().min(1).max(500),
  albumName: z.string(),
  duration: z.number().finite(),
  syncedLyrics: z.string().nullable(),
  plainLyrics: z.string().nullish(),
  instrumental: z.boolean().optional(),
});
const MAX_RESPONSE_BYTES = 1_000_000;

export async function searchLRCLib(input: z.infer<typeof SearchLRCLibInputSchema>) {
  if (isDemoFunctionsEmulator) return null;
  return chooseSyncedLyrics(await fetchCandidates(input.title, input.artist), input);
}

class TemporaryFailure extends Error {}

async function fetchPage(url: URL) {
  const response = await fetch(url, {
    headers: { "User-Agent": "Lymo/1.1.0 (https://play.google.com/store/apps/details?id=com.parkcool.lymoapp)" },
    signal: AbortSignal.timeout(3_000),
    redirect: "error",
  });
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 404 && url.pathname.startsWith("/api/get/")) return null;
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

function validatedLines(text: string, duration: number) {
  const lyrics = parseLyrics(text, duration);
  if (lyrics.length === 0 || lyrics.length > 300) return null;
  if (lyrics.reduce((total, line) => total + line.text.length, 0) > 18_000) return null;
  return lyrics;
}

// Read-only results never receive invented timestamps. A plain-text track
// has its own id and is not indexed as a synchronized recording.
function readCandidate(item: unknown, allowPlain: boolean) {
  const parsed = CandidateSchema.safeParse(item);
  if (!parsed.success) return null;
  const c = parsed.data;
  if (c.instrumental || c.name.length > 200 || c.artistName.length > 200 || c.albumName.length > 500 ||
    c.duration < 1 || c.duration > 3600 || /[\p{Cc}]/u.test(c.name + c.artistName + c.albumName)) return null;
  const duration = Math.round(c.duration);
  let lyrics = c.syncedLyrics && c.syncedLyrics.length <= 40_000
    ? validatedLines(c.syncedLyrics, duration) : null;
  const timed = !!lyrics;
  if (!lyrics && allowPlain && c.plainLyrics && c.plainLyrics.length <= 20_000) {
    const lines = c.plainLyrics.split(/\r?\n/u).map(line => line.trim()).filter(Boolean);
    if (lines.length && lines.length <= 300 && lines.join("").length <= 18_000) {
      lyrics = lines.map(text => ({ text, start: 0, end: 0 }));
    }
  }
  if (!lyrics) return null;
  const album = c.albumName.trim();
  return {
    providerId: c.id, timed, seconds: c.duration,
    id: timed ? "lrclib-" + documentKey(label(c.name), label(c.artistName), duration) : "plain-" + c.id,
    fields: {
      title: c.name, artists: [c.artistName],
      album: album && label(album) !== "null" ? album : null,
      albumArt: "", publishedAt: null, durationInSeconds: duration,
      ...(!timed && { lyricsTiming: "plain" as const }),
    },
    lyrics,
  };
}

function records(candidates: unknown) {
  if (!Array.isArray(candidates) || candidates.length > 500) throw new Error("Unexpected LRCLib search response");
  return candidates;
}

// Automatic matches require complete credits and version labels. The scorer
// accepts punctuation, width and featuring variations only in its exact tier.
function directResult(candidates: unknown, input: TrackSearch) {
  const score = recordingScorer(input);
  const matches = records(candidates).flatMap(item => {
    const match = readCandidate(item, false);
    if (!match) return [];
    const { title, artists } = match.fields;
    const rank = score(title, artists, match.seconds);
    if (rank < 1) return [];
    const same = label(input.title) === label(title) && label(input.artist) === label(artists[0]);
    return [{ match, rank: rank + Number(same) }];
  }).sort((a, b) => b.rank - a.rank || Number(!!b.match.fields.album) - Number(!!a.match.fields.album));
  const best = matches[0];
  if (!best) return null;
  // Equal evidence for genuinely different results requires a listener choice.
  if (matches.some(other => other.rank === best.rank && (other.match.id !== best.match.id ||
    JSON.stringify(other.match.lyrics) !== JSON.stringify(best.match.lyrics)))) return "ambiguous" as const;
  return best.match;
}

export function chooseDirectTrack(candidates: unknown, input: TrackSearch) {
  const result = directResult(candidates, input);
  return result === "ambiguous" ? null : result;
}

// Both the old app and 1.1.0 understand a definitive metadata miss.
// Unlike a service outage this leads directly to choosing a version.
function requireSelection(): never {
  throw new KnownError(ERROR_CODES.EXTERNAL_TRACK_NOT_FOUND, "Multiple lyric versions");
}

export async function searchDirectTrack(input: TrackSearch) {
  if (isDemoFunctionsEmulator) return null;
  const first = directResult(await fetchCandidates(input.title, input.artist), input);
  if (first === "ambiguous") requireSelection();
  if (first) return first;
  // Credit punctuation often differs across catalogs. Only broaden the query,
  // never the final comparison, and never retry a rejected or timed-out search.
  const shortArtist = input.artist.split(/(?:\s+(?:feat(?:uring)?|ft)\.?\s+|[,、;]|\s+[&×]\s+)/iu)[0].trim();
  const shortTitle = input.title.replace(/\s*[(\[]\s*(?:feat(?:uring)?|ft)\.?\s+[^()\[\]]+[)\]]/iu, "").trim();
  if (!shortArtist || !shortTitle || (shortArtist === input.artist && shortTitle === input.title)) return null;
  await wait(220);
  const second = directResult(await fetchCandidates(shortTitle, shortArtist), input);
  if (second === "ambiguous") requireSelection();
  return second;
}

function manualItem(match: NonNullable<ReturnType<typeof readCandidate>>): CatalogItem | undefined {
  if (!match.providerId) return;
  const { title, artists, album, albumArt, durationInSeconds } = match.fields;
  const fingerprint = documentKey(match.providerId, title, artists[0], album ?? "", durationInSeconds,
    Number(match.timed), JSON.stringify(match.lyrics));
  return {
    source: "lrclib", title, artists, album, albumArt, durationInSeconds, timed: match.timed,
    lineCount: match.lyrics.length, firstLineAt: match.timed ? match.lyrics[0].start : null,
    selection: { providerId: match.providerId, fingerprint },
  };
}

export function catalogChoices(candidates: unknown) {
  return records(candidates).flatMap(item => {
    const match = readCandidate(item, true);
    const choice = match && manualItem(match);
    return choice ? [choice] : [];
  }).slice(0, 20);
}

export async function searchCatalogProvider(query: string): Promise<CatalogItem[]> {
  if (isDemoFunctionsEmulator) return [];
  const url = new URL("https://lrclib.net/api/search");
  url.searchParams.set("q", query);
  return catalogChoices(await fetchPage(url));
}

export async function fetchSelection(providerId: number, fingerprint: string) {
  if (isDemoFunctionsEmulator || !Number.isSafeInteger(providerId) || providerId <= 0) return null;
  const data = await fetchPage(new URL("https://lrclib.net/api/get/" + providerId));
  const match = readCandidate(data, true);
  if (!match || match.providerId !== providerId) return null;
  const item = manualItem(match);
  if (item?.source !== "lrclib" || item.selection.fingerprint !== fingerprint) return null;
  return match;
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
    if (candidate.instrumental || !text || text.length > 40_000) return [];

    const score = scoreTrack(candidate.name, candidate.artistName, candidate.duration);
    return score < 0 ? [] : [{ candidate, text, score }];
  });
  ranked.sort((a, b) => b.score - a.score);

  let best: NonNullable<z.infer<typeof SearchLRCLibOutputSchema>> | null = null;
  let top = -1;
  for (const { candidate, text, score } of ranked) {
    if (best && score < top) break;
    const lyrics = validatedLines(text, duration);
    if (!lyrics) continue;
    if (best) {
      if (JSON.stringify(lyrics) !== JSON.stringify(best.lyrics)) requireSelection();
      continue;
    }
    top = score;
    best = {
      lyrics,
      title: candidate.name,
      artist: candidate.artistName,
      album: candidate.albumName,
      duration: candidate.duration,
    };
  }
  return best;
}
