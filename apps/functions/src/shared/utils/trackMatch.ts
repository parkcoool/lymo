import type { TrackSearch } from "@lymo/schemas/functions";

import calculateSimilarity from "./calculateSimilarity";

const nonNameCharacters = new RegExp("[^\\p{L}\\p{N}]+", "gu");

function normalize(text: string) {
  const canonical = text.normalize("NFKC").toLowerCase().trim();
  return canonical.replace(nonNameCharacters, " ").trim() || canonical;
}

// Match version labels only in a subtitle. "Live" can itself be a song name.
function titleParts(text: string) {
  const full = text.normalize("NFKC").toLowerCase().trim();
  const [title, ...labels] = full.split(/\s+[-–—]\s+|[([]/);
  const subtitle = labels.join(" ");
  const version = subtitle.match(/\b(live|acoustic|instrumental|remix|karaoke|sped up|slowed)\b/);
  // Different numbered parts are different tracks, even when their names differ by a single digit.
  const part = full.match(/\b(?:pt|part|vol)\.?\s*(\d+)\b/)?.[1];
  return { full: normalize(full), title: normalize(title), version: version?.[0], part };
}

export function createTrackScorer(query: TrackSearch, tolerance: number) {
  const wanted = titleParts(query.title);
  const artist = normalize(query.artist);
  return (name: string, artists: string[], duration: number) => {
    const difference = Math.abs(duration - query.durationInSeconds);
    if (difference > tolerance) return -1;
    const candidate = titleParts(name);
    if (!candidate.full || candidate.version !== wanted.version || candidate.part !== wanted.part) return -1;
    const titleScore = Math.max(
      calculateSimilarity(candidate.full, wanted.full),
      candidate.title && wanted.title && (candidate.full === candidate.title || wanted.full === wanted.title)
        ? calculateSimilarity(candidate.title, wanted.title) * 0.92 : 0
    );
    if (titleScore < 0.72) return -1;
    const artistScore = Math.max(0, ...artists.map((value) => {
      const other = normalize(value);
      if (!other) return 0;
      if ((" " + artist + " ").includes(" " + other + " ")) return 1;
      return calculateSimilarity(other, artist);
    }));
    if (artistScore < 0.7) return -1;
    return titleScore * 0.5 + artistScore * 0.3 + (1 - difference / tolerance) * 0.2;
  };
}
