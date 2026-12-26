import type { TrackSearch } from "@lymo/schemas/functions";

import calculateSimilarity from "./calculateSimilarity";

const nonNameCharacters = new RegExp("[^\\p{L}\\p{N}]+", "gu");
const credit = /(?:[([]|\s[-–—]\s)\s*(?:feat(?:uring)?|ft)\.?\s+([^()[\]]+?)(?:[)\]]|(?=\s[-–—]\s|[([]|$))/iu;
const recording = /(?:^| )(?:live|acoustic|instrumental|remix|karaoke|sped up|slowed|[\p{L}]+ (?:version|버전)|(?:part|vol) \d+)(?= |$)/gu;

function normalize(text: string) {
  const canonical = text.normalize("NFKC").toLowerCase().trim();
  return canonical.replace(nonNameCharacters, " ").trim() || canonical;
}

function titleParts(text: string) {
  const raw = text.normalize("NFKC").trim();
  const guest = raw.match(credit)?.[1];
  // Only the credit may be omitted. Keep the rest, including any following " - Live".
  const title = normalize(raw.replace(credit, " ")).replace(/\bver\b/g, "version").replace(/\bpt\b/g, "part");
  return {
    full: normalize(raw), title,
    guest: guest ? normalize(guest) : undefined,
    version: (title.match(recording) ?? []).map(value => value.trim()).join(" "),
  };
}

function credits(names: string[]) {
  const parts = names.flatMap(name => name.split(/[,;、]|\s&\s|\b(?:feat(?:uring)?|ft)\.?\s+/i))
    .map(normalize).filter(Boolean);
  return { full: parts.join(" "), lead: parts[0] ?? "" };
}

// Scores are for ranking candidates from the same query. A negative score rules a candidate out.
export function createTrackScorer(query: TrackSearch, tolerance: number, expectedArtists = [query.artist]) {
  const wanted = titleParts(query.title);
  const artist = credits(expectedArtists);
  return (name: string, artists: string[], duration: number) => {
    const difference = Math.abs(duration - query.durationInSeconds);
    if (difference > tolerance) return -1;
    const candidate = titleParts(name);
    if (!candidate.title || candidate.version !== wanted.version) return -1;
    if (candidate.guest && wanted.guest && candidate.guest !== wanted.guest) return -1;
    const titleScore = Math.max(
      calculateSimilarity(candidate.full, wanted.full),
      calculateSimilarity(candidate.title, wanted.title) * 0.92
    );
    if (titleScore < 0.72) return -1;
    const other = credits(artists);
    if (!other.full) return -1;
    const artistScore = Math.max(
      calculateSimilarity(artist.full, other.full),
      calculateSimilarity(artist.lead, other.lead)
    );
    if (artistScore < 0.7) return -1;
    // Duration is rounded to seconds. Put unambiguous matches ahead of partial credits.
    const exact = candidate.title === wanted.title && candidate.guest === wanted.guest && other.full === artist.full;
    return (exact ? 1 : 0) + titleScore * 0.5 + artistScore * 0.3 + (1 - difference / tolerance) * 0.2;
  };
}
