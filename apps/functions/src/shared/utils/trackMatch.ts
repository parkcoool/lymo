import type { TrackSearch } from "@lymo/schemas/functions";

import calculateSimilarity from "./calculateSimilarity";

const nonNameCharacters = new RegExp("[^\\p{L}\\p{N}]+", "gu");
const credit = /\s*(?:[([]|\s[-–—]\s)\s*(?:feat(?:uring)?|ft)\.?\s+[^\])]+[\])]?\s*$/i;
const recording = /\b(?:live|acoustic|instrumental|remix|karaoke|sped up|slowed|[\p{L}]+ (?:ver|version)|(?:pt|part|vol) \d+)\b/gu;

function normalize(text: string) {
  const canonical = text.normalize("NFKC").toLowerCase().trim();
  return canonical.replace(nonNameCharacters, " ").trim() || canonical;
}

function titleParts(text: string) {
  const raw = text.normalize("NFKC").trim();
  const title = normalize(raw.replace(credit, ""));
  return { full: normalize(raw), title, version: (title.match(recording) ?? []).join(" ") };
}

// Scores are for ranking candidates from the same query. A negative score rules a candidate out.
export function createTrackScorer(query: TrackSearch, tolerance: number) {
  const wanted = titleParts(query.title);
  const artist = normalize(query.artist);
  return (name: string, artists: string[], duration: number) => {
    const difference = Math.abs(duration - query.durationInSeconds);
    if (difference > tolerance) return -1;
    const candidate = titleParts(name);
    if (!candidate.title || candidate.version !== wanted.version) return -1;
    const titleScore = Math.max(
      calculateSimilarity(candidate.full, wanted.full),
      calculateSimilarity(candidate.title, wanted.title) * 0.92
    );
    if (titleScore < 0.72) return -1;
    const artistScore = Math.max(0, ...artists.map((value) => {
      const other = normalize(value);
      if (!other) return 0;
      if ((" " + artist + " ").includes(" " + other + " ")) return 1;
      return calculateSimilarity(other, artist);
    }));
    if (artistScore < 0.7) return -1;
    // A sub-second rounding difference must not let a featured guest outrank an exact credit.
    const exact = candidate.full === wanted.full && normalize(artists[0] ?? "") === artist;
    return (exact ? 1 : 0) + titleScore * 0.5 + artistScore * 0.3 + (1 - difference / tolerance) * 0.2;
  };
}
