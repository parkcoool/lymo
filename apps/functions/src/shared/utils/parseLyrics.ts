import { Lyric } from "@lymo/schemas/shared";

export default function parseLyrics(lyricsString: string, duration: number): Lyric[] {
  const events = new Map<number, string[]>();

  for (const line of lyricsString.split(/\r?\n/)) {
    const leadingTags = line.trimStart().match(/^(?:\[\d{1,3}:[0-5]\d(?:\.\d{1,3})?\]\s*)+/)?.[0];
    if (!leadingTags) continue;

    const text = line.trimStart().slice(leadingTags.length).trim();
    const timestamps = /\[(\d{1,3}):([0-5]\d(?:\.\d{1,3})?)\]/g;
    for (const [, minutes, seconds] of leadingTags.matchAll(timestamps)) {
      const time = Number(minutes) * 60 + Number(seconds);
      if (time >= duration) continue;
      const lines = events.get(time) ?? [];
      if (text && !lines.includes(text)) lines.push(text);
      events.set(time, lines);
    }
  }

  const timeline = [...events].sort(([left], [right]) => left - right);
  return timeline.flatMap(([start, lines], index) => {
    if (lines.length === 0) return [];
    return [{ text: lines.join("\n"), start, end: timeline[index + 1]?.[0] ?? duration }];
  });
}
