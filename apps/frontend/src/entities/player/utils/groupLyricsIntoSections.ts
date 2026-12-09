import type { GroundedFact } from "@lymo/schemas/doc";
import type { Lyric, WordNote } from "@lymo/schemas/shared";

import type { Section } from "../models/types";

interface ProcessLyricsParams {
  lyrics: Lyric[];
  sectionBreaks?: number[];
  lyricTranslations?: (string | null)[];
  sectionNotes?: (string | null)[];
  sectionFacts?: GroundedFact[];
  wordNotes?: WordNote[];
}

export default function groupLyricsIntoSections({
  lyrics,
  sectionBreaks = [],
  lyricTranslations,
  sectionNotes,
  sectionFacts = [],
  wordNotes = [],
}: ProcessLyricsParams): Section[] {
  if (lyrics.length === 0) return [];

  const notesByLine = new Map<number, WordNote[]>();
  for (const note of wordNotes) {
    const notes = notesByLine.get(note.lyricIndex) ?? [];
    notes.push(note);
    notesByLine.set(note.lyricIndex, notes);
  }

  const factsByNoteIndex = new Map<number, GroundedFact[]>();
  for (const fact of Array.isArray(sectionFacts) ? sectionFacts : []) {
    const index = fact?.sectionIndex;
    if (typeof index !== "number" || !Number.isSafeInteger(index) || index < 0) continue;
    const facts = factsByNoteIndex.get(index) ?? [];
    facts.push(fact);
    factsByNoteIndex.set(index, facts);
  }

  // Preserve the original note index when recovering boundaries from old stories.
  const boundaries = new Map<number, number>();
  sectionBreaks.forEach((line, index) => {
    if (Number.isInteger(line) && line >= 0 && line < lyrics.length - 1 && !boundaries.has(line)) {
      boundaries.set(line, index);
    }
  });

  const ends = Array.from(boundaries.keys()).sort((left, right) => left - right);
  ends.push(lyrics.length - 1);

  let start = 0;
  return ends.map((end) => {
    const noteIndex = boundaries.get(end) ?? sectionBreaks.length;
    const section = {
      lyrics: lyrics.slice(start, end + 1).map((lyric, index) => ({
        ...lyric,
        translation: lyricTranslations?.[start + index],
        wordNotes: notesByLine.get(start + index),
      })),
      note: sectionNotes?.[noteIndex] ?? null,
      facts: factsByNoteIndex.get(noteIndex),
    };
    start = end + 1;
    return section;
  });
}
