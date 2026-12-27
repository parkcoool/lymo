import { setTimeout as wait } from "node:timers/promises";

import { ERROR_CODES } from "@lymo/schemas/error";
import type { CatalogItem, TrackSearch } from "@lymo/schemas/functions";
import { z } from "zod";

import { isDemoFunctionsEmulator } from "@/config/firebaseRuntime";
import KnownError from "@/shared/errors/KnownError";
import { documentKey } from "@/shared/http/callable";
import { readJsonResponse } from "@/shared/http/readJsonResponse";
import { recordingLabel as label } from "@/shared/tools/recordingIndex";
import { consistentEdition } from "@/shared/utils/lyricTiming";
import parseLyrics from "@/shared/utils/parseLyrics";
import { createTrackScorer, orderedRecording } from "@/shared/utils/trackMatch";

import { confirmSpelling, localizedQuery, matchingCredit } from "../localizedArtists";
import { preferComplete } from "../recordingQuality";
import { displayName, lyricScorer, searchSpellings } from "../spellings";
import { chooseTimeline, confirmedOffset } from "../timelineConsensus";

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
let retryAt = 0;

async function fetchPage(url: URL) {
  if (Date.now() < retryAt) throw new Error("LRCLib search paused: 429");
  const response = await fetch(url, {
    headers: { "User-Agent": "Lymo/1.1.0 (https://play.google.com/store/apps/details?id=com.parkcool.lymoapp)" },
    signal: AbortSignal.timeout(3_000),
    redirect: "error",
  });
  if (!response.ok) {
    if (response.status === 429) {
      const header = response.headers.get("retry-after")?.trim() ?? "";
      const now = Date.now();
      const until = /^\d+$/u.test(header) ? now + Number(header) * 1_000 : Date.parse(header);
      const next = Number.isFinite(until) ? until : now + 60_000;
      if (next > now) retryAt = Math.max(retryAt, next);
    }
    await response.body?.cancel();
    if (response.status === 404 && url.pathname.startsWith("/api/get/")) return null;
    if (response.status >= 500 || response.status === 408) throw new TemporaryFailure();
    throw new Error(`LRCLib search failed: ${response.status}`);
  }
  return readJsonResponse(response, MAX_RESPONSE_BYTES);
}

async function fetchCandidates(title: string, artist?: string) {
  const url = new URL("https://lrclib.net/api/search");
  url.searchParams.set("track_name", title);
  if (artist) url.searchParams.set("artist_name", artist);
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
  // Manual selection must keep the exact printed form for its fingerprint.
  const title = allowPlain ? c.name : displayName(c.name);
  const album = allowPlain ? c.albumName.trim() : displayName(c.albumName.trim());
  return {
    providerId: c.id, timed, seconds: c.duration,
    id: timed ? "lrclib-" + documentKey(label(title), label(c.artistName), duration) : "plain-" + c.id,
    fields: {
      title, artists: [c.artistName],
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

// The provider publishes fractional seconds. Both that duration and the
// whole second stored in the index must fit the player's original window.
function fitsPlayer(match: Match, input: TrackSearch) {
  const seconds = input.durationInSeconds;
  return Math.abs(match.seconds - seconds) <= 2 &&
    Math.abs(match.fields.durationInSeconds - seconds) <= 2;
}

// Automatic matches require complete credits and version labels. The scorer
// accepts punctuation, width and featuring variations only in its exact tier.
function directResult(candidates: unknown, input: TrackSearch) {
  const score = lyricScorer(input);
  const page = records(candidates);
  const matches = page.flatMap(item => {
    const match = readCandidate(item, false);
    if (!match || !fitsPlayer(match, input) || !consistentEdition(input.title, match.lyrics)) return [];
    const { title, artists } = match.fields;
    const rank = score(title, artists[0], match.seconds);
    if (rank < 1) return [];
    const same = label(input.title) === label(title) && label(input.artist) === label(artists[0]);
    return [{ match, rank: rank + Number(same) }];
  });
  return bestRecording(matches, page);
}

type Match = NonNullable<ReturnType<typeof readCandidate>>;

function bestRecording(matches: { match: Match; rank: number }[], page: unknown[]) {
  matches = preferComplete(matches, ({ match }) => ({
    title: match.fields.title, artist: match.fields.artists[0], seconds: match.seconds, lyrics: match.lyrics,
  }));
  const selected = pickTimeline(matches, page);
  if (!selected || selected === "ambiguous") return selected;
  // Unrelated compilation names are common. Leaving the album unset lets
  // the installed app display the player's album for this release.
  const albums = new Set(matches.map(row => label(row.match.fields.album ?? "")).filter(Boolean));
  const unknown = /^(?:unknown(?: album)?|singles?|playlist|telegram|ymusic|n\/a)$/iu;
  if (albums.size > 1 || unknown.test(selected.fields.album ?? "")) {
    return { ...selected, fields: { ...selected.fields, album: null } };
  }
  return selected;
}

function pickTimeline(matches: { match: Match; rank: number }[], page: unknown[]) {
  matches.sort((a, b) => b.rank - a.rank || Number(!!b.match.fields.album) - Number(!!a.match.fields.album));
  const best = matches[0];
  if (!best) return null;
  const top = matches.filter(row => row.rank === best.rank).map(row => row.match);
  if (top.some(match => match.fields.durationInSeconds !== best.match.fields.durationInSeconds)) {
    return "ambiguous" as const;
  }
  const chosen = chooseTimeline(top, matches.map(row => row.match));
  if (chosen) return chosen;
  if (matches.length === 2 && top.length === 2 && page.length <= 32) {
    const { title, artists, durationInSeconds } = best.match.fields;
    const sameLabel = (m: Match) => label(m.fields.title) === label(title) &&
      label(m.fields.artists[0]) === label(artists[0]);
    if (!top.every(sameLabel)) return "ambiguous" as const;
    const witnesses = page.flatMap(item => {
      const row = readCandidate(item, false);
      if (!row || !sameLabel(row)) return [];
      return Math.abs(row.seconds - durationInSeconds) <= Math.min(8, durationInSeconds * 0.05) ? [row] : [];
    });
    return confirmedOffset(top, witnesses) ?? "ambiguous" as const;
  }
  return "ambiguous" as const;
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

async function translatedCredits(input: TrackSearch) {
  const wanted = localizedQuery(input);
  if (!wanted) return null;
  await wait(250);
  const page = records(await fetchCandidates(wanted.title));
  const matches = page.flatMap(item => {
    const match = readCandidate(item, false);
    if (!match?.providerId || match.lyrics.length < 4 || !consistentEdition(input.title, match.lyrics)) return [];
    const difference = Math.abs(match.seconds - input.durationInSeconds);
    if (!fitsPlayer(match, input) ||
      match.lyrics[match.lyrics.length - 1].start - match.lyrics[0].start < 0.55 * match.seconds) return [];
    const { title, artists } = match.fields;
    const names = matchingCredit(wanted, title, artists[0]);
    return names ? [{ names, match, rank: 2 - difference }] : [];
  });
  if (!matches.length) return null;
  const labels = new Set(matches.map(row => JSON.stringify(row.names).toLowerCase()));
  if (labels.size !== 1) requireSelection();
  const best = bestRecording(matches, page);
  if (best === "ambiguous") requireSelection();
  if (!best) return null;
  const confirmed = await confirmSpelling(wanted.names, matches[0].names);
  if (confirmed === undefined) throw new KnownError(ERROR_CODES.TRACK_LOOKUP_FAILED);
  return confirmed ? best : null;
}

export async function searchDirectTrack(input: TrackSearch) {
  if (isDemoFunctionsEmulator) return null;
  const queries = [input, ...searchSpellings(input)];
  for (const query of queries) {
    if (query !== input) await wait(250);
    const match = directResult(await fetchCandidates(query.title, query.artist), input);
    if (match === "ambiguous") requireSelection();
    if (match) return match;
  }
  return translatedCredits(input);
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
    if (score < 0) return [];
    const lyrics = validatedLines(text, duration);
    if (!lyrics || !consistentEdition(title, lyrics)) return [];
    return [{ candidate, score, lyrics, providerId: candidate.id }];
  });
  const complete = preferComplete(ranked, ({ candidate, lyrics }) => ({
    title: candidate.name, artist: candidate.artistName, lyrics, seconds: duration,
  })).sort((a, b) => b.score - a.score);
  if (!complete.length) return null;
  const ties = complete.filter(entry => entry.score === complete[0].score);
  // Reordered credits can also reach the exact tier. Similar words and
  // timestamps cannot decide who performed the lead on a tied recording.
  if (ties.length > 1) {
    const identities = ties.map(({ score, candidate: c }) => score < 1
      ? JSON.stringify([label(c.name), label(c.artistName)])
      : orderedRecording({ title: c.name, artist: c.artistName }, input.artists));
    if (new Set(identities).size > 1) requireSelection();
  }
  const { lyrics, candidate } = chooseTimeline(ties) ?? requireSelection();
  return {
    lyrics,
    title: candidate.name,
    artist: candidate.artistName,
    album: candidate.albumName,
    duration: candidate.duration,
  };
}
