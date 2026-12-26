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
    title,
    guest,
    version: (title.match(recording) ?? []).map(value => value.trim()).join(" "),
  };
}

// Spotify supplies an array with real artist boundaries. Only split free-form media metadata.
function credits(names: string | string[], guest?: string) {
  const split = (text: string) => text.split(/[,;、]|\s&\s|\b(?:feat(?:uring)?|ft)\.?\s+/i);
  const primary = Array.isArray(names) ? names : split(names);
  const combined = [...primary, ...(guest ? split(guest) : [])];
  const parts = [...new Set(combined.map(normalize).filter(Boolean))];
  const lead = normalize(primary[0] ?? "");
  const label = normalize(Array.isArray(names) ? names.join(" ") : names);
  return { ordered: parts.join(" "), members: [...parts].sort().join("\n"), parts, lead, label };
}

type Credits = ReturnType<typeof credits>;

function compareCredits(wanted: Credits, other: Credits) {
  if (!wanted.ordered || !other.ordered) return -1;
  if (wanted.ordered === other.ordered) return 1;
  if (wanted.members === other.members) return 0.99;
  // A media app can omit collaborators. Do not replace an explicit guest with a different one.
  const subset = (a: Credits, b: Credits) => a.parts.every(name => b.parts.includes(name));
  // A complete display name may itself contain commas or an ampersand.
  if (wanted.label === other.lead && wanted.ordered === wanted.label) return 0.9;
  if (other.label === wanted.lead && other.ordered === other.label) return 0.9;
  if (wanted.lead === other.lead && (subset(wanted, other) || subset(other, wanted))) return 0.9;
  if (wanted.parts.length > 1 || other.parts.length > 1) return -1;
  return calculateSimilarity(wanted.ordered, other.ordered);
}

// Scores are for ranking candidates from the same query. A negative score rules a candidate out.
export function createTrackScorer(query: TrackSearch, tolerance: number, expectedArtists?: string[]) {
  const wanted = titleParts(query.title);
  const artist = credits(expectedArtists ?? query.artist, wanted.guest);
  return (name: string, artists: string | string[], duration: number) => {
    const difference = Math.abs(duration - query.durationInSeconds);
    if (difference > tolerance) return -1;
    const candidate = titleParts(name);
    if (!candidate.title || candidate.version !== wanted.version) return -1;
    const titleScore = calculateSimilarity(candidate.title, wanted.title);
    if (titleScore < 0.72) return -1;
    const artistScore = compareCredits(artist, credits(artists, candidate.guest));
    if (artistScore < 0.7) return -1;
    // Duration is rounded to seconds. Put unambiguous matches ahead of partial credits.
    const exact = candidate.title === wanted.title && artistScore >= 0.99;
    return (exact ? 1 : 0) + titleScore * 0.5 + artistScore * 0.3 + (1 - difference / tolerance) * 0.2;
  };
}
