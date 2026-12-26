import type { LyricRow } from "@/entities/player/ui/Lyrics/Lyrics";

export type ReaderItem = { kind: "line" | "note"; line: number; row: LyricRow } | null;

// The player clock, saved positions and line finder always use lyric numbers.
// A commentary block may be taller than the viewport. Give it a separate
// measured item, so scrollToIndex can target the actual lyric below it.
export function readerItems(rows: LyricRow[], annotations: boolean) {
  const items: ReaderItem[] = [];
  const indices = rows.map((row, line) => {
    if (annotations && row.note && row.note !== "null") items.push({ kind: "note", line, row });
    return items.push({ kind: "line", line, row }) - 1;
  });
  if (items.length) items.push(null);
  return { items, indices };
}
