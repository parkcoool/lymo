import type { Lyric } from "@lymo/schemas/shared";

import { orderedRecording } from "@/shared/utils/trackMatch";

type Timed = { lyrics: Lyric[]; seconds: number; title: string; artist: string };

// Occasionally an original is filed under the English edition. A short
// multilingual interjection isn't enough evidence to reject a recording.
export function consistentEdition(title: string, lyrics: Lyric[]) {
  if (!/\b(?:eng?|english)[\s-]+ver(?:sion)?\b/iu.test(title)) return true;
  const words = lyrics.map(line => line.text).join("");
  const hangul = words.match(/[가-힣]/gu)?.length ?? 0;
  const latin = words.match(/\p{Script=Latin}/gu)?.length ?? 0;
  return hangul < 40 || hangul * 4 < latin;
}

function opening({ lyrics, title, artist }: Timed) {
  const phrase = lyrics.slice(0, 8).map(line => line.text).join("")
    .normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "").slice(0, 48);
  if (phrase.length !== 48) return;
  return orderedRecording({ title, artist }) + phrase;
}

// Don't let copies of a truncated upload outvote a complete recording.
// Never penalize a long instrumental outro without a matching alternative.
export function preferComplete<T>(rows: T[], details: (row: T) => Timed): T[] {
  if (rows.length < 2 || rows.length > 32) return rows;
  const candidates = rows.map(row => {
    const item = details(row);
    const last = item.lyrics[item.lyrics.length - 1].start;
    return { row, item, last };
  });
  const full = candidates.filter(({ item, last }) => last > 0.88 * item.seconds);
  if (!full.length || full.length === rows.length) return rows;
  const alternatives = full.map(({ item }) => ({ key: opening(item), first: item.lyrics[0].start }));
  return candidates.filter(({ item, last }) => {
    if (last > 0.72 * item.seconds || item.seconds - last < 40) return true;
    const intro = opening(item);
    return !intro || !alternatives.some(other =>
      Math.abs(item.lyrics[0].start - other.first) <= 2 && intro === other.key);
  }).map(({ row }) => row);
}
