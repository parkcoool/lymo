import type { TrackSearch } from "@lymo/schemas/functions";

import { recordingScorer } from "@/shared/tools/recordingIndex";

import { korean, possibleSpelling } from "./pronunciation";

export const joiner = /\s+및\s+|\s+[&×•]\s+|[,、;]\s*/u;
const joint = /\s+및\s+|\s+•\s+/gu;
const feature = /\s*[(\[]\s*(?:feat(?:uring)?|ft)\.?\s+[^()[\]]+[)\]]/iu;

// A name printed twice in different scripts can be looked up in either one.
// Do not split arbitrary band names, guests, or two independent credits.
function bilingual(name: string) {
  const pair = /^([^()[\]]+)\s*\(([^()[\]]+)\)$/u.exec(name.normalize("NFKC"));
  if (!pair || /\b(?:feat(?:uring)?|ft|with|and|x|cover|live|remix|prod(?:ucer)?|version|instrumental|karaoke|tribute)\b|\s및\s|피처링|리믹스|라이브|커버|프로듀서/iu.test(name)) return [];
  const [a, b] = pair.slice(1).map(part => part.trim());
  if (!a || !b || !/\p{L}/u.test(a) || !/\p{L}/u.test(b)) return [];
  if (korean.test(a) && possibleSpelling(a, b, true)) return [b, a];
  if (korean.test(b) && possibleSpelling(b, a, true)) return [a, b];
  return [];
}

// Providers sometimes repeat the entire display name as the subtitle.
// A title that is itself an edition label can also be a true live edit.
export function displayName(name: string) {
  const twice = /^([^()]+) \(\1\)$/iu.exec(name);
  if (!twice || /\b(?:live|remix|version|ver|mix|instrumental|cover|karaoke|acoustic|edit|demo|clean|explicit)\b|라이브|리믹스|버전/iu.test(twice[1])) return name;
  return twice[1];
}

export function edition(title: string) {
  // Keep the distinction from the explicit, original or other language cut.
  return displayName(title.normalize("NFKC"))
    .replace(/\s*[(\[]\s*(clean|explicit)(?:\s+(?:version|ver\.?))?\s*[)\]]$/iu, " ($1)")
    .replace(/([([]\s*)(?:eng|en|english)(?=\s+ver(?:sion)?\b)/iu, "$1English")
    .replace(/([([]\s*)(?:jpn|jp|japanese)(?=\s+ver(?:sion)?\b)/iu, "$1Japanese");
}

// Alternative spellings must pass the same recording test, including every
// credited artist, every version label and the two-second duration window.
export function lyricScorer(input: TrackSearch) {
  const original = recordingScorer(input);
  const title = edition(input.title);
  const artist = input.artist.replace(joint, ", ");
  const pair = bilingual(artist);
  const choices = [artist, ...pair].map(name =>
    recordingScorer({ ...input, title, artist: name }));
  return (name: string, printed: string, duration: number) => {
    const other = printed.replace(joint, ", ");
    const aliases = bilingual(other);
    // Never discard a conflicting spelling that both labels supply.
    if (pair.length && aliases.length && pair.some((value, i) =>
      value.toLowerCase() !== aliases[i].toLowerCase())) return -1;
    const rank = original(name, [printed], duration);
    if (rank >= 1) return rank;
    const normalized = edition(name);
    const spellings = [other, ...aliases];
    let best = -1;
    for (const score of choices) {
      for (const spelling of spellings) best = Math.max(best, score(normalized, [spelling], duration));
    }
    return best;
  };
}

export function searchSpellings({ artist, title }: TrackSearch) {
  const alternatives: { title: string; artist: string }[] = [];
  const add = (t: string, a: string) => {
    t = t.trim();
    a = a.trim();
    if (!t || !a || (t === title && a === artist)) return;
    if (alternatives.some(pair => pair.artist === a && pair.title === t)) return;
    alternatives.push({ title: t, artist: a });
  };
  const names = artist.split(joiner).map(name => name.trim()).filter(Boolean);
  const combined = names.join(" ");
  const shortTitle = title.replace(feature, "").trim();
  const lead = names[0]?.split(/\s+(?:feat(?:uring)?|ft)\.?\s+/iu)[0];
  const cleanTitle = title.replace(/\s*[(\[]\s*(clean|explicit)\s+(?:version|ver\.?)\s*[)\]]$/iu, " ($1)");
  const soundtrack = title.replace(/\s*[(\[]From\s+.+?\/Soundtrack Version[)\]]$/iu, "");
  // LRCLIB's word search works with a flat list of names. Keep them all
  // before trying the lead alone, so remixes cannot crowd the original out.
  if (names.length > 1 || cleanTitle !== title) add(cleanTitle, combined);
  if (soundtrack !== title) add(soundtrack, combined);
  const alternate = bilingual(artist)[0];
  if (alternate) add(title, alternate);
  if (lead) add(shortTitle, lead);
  return alternatives.slice(0, 3);
}
