import type { Track } from "@lymo/schemas/doc";
import type { Lyric } from "@lymo/schemas/shared";

import { isEnglishEdition } from "./trackMatch";

// Occasionally an original is filed under the English edition. A short
// multilingual interjection isn't enough evidence to reject a recording.
export function consistentEdition(title: string, lyrics: Lyric[]) {
  if (!isEnglishEdition(title)) return true;
  const words = lyrics.map(line => line.text).join("");
  const hangul = words.match(/[가-힣]/gu)?.length ?? 0;
  const latin = words.match(/\p{Script=Latin}/gu)?.length ?? 0;
  return hangul < 40 || hangul * 4 < latin;
}

// The document schema also accepts legacy, empty and untimed lyrics.
// An explicit library link can still open these. Automatic lookup must
// be able to follow the same provider that the story worker will choose.
export function canFollowRecording(id: string, track: Track) {
  if (id.startsWith("choice-") || track.lyricsTiming === "plain") return false;
  const lines = track.lyrics.lrclib?.length ? track.lyrics.lrclib : track.lyrics.none;
  if (!lines?.length || lines.length > 300) return false;
  let total = 0;
  for (const [i, line] of lines.entries()) {
    total += line.text.length;
    if (total > 18_000 || !line.text.trim() || line.start < 0 || line.end <= line.start ||
      line.end > track.durationInSeconds || (i > 0 && lines[i - 1].end > line.start)) return false;
  }
  return consistentEdition(track.title, lines);
}
