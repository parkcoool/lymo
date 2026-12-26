import type { GeneratedStoryFields, GroundedFact } from "@lymo/schemas/doc";

import type { StoryCheckpoint } from "../story/flows/generateStory/flow";
import { noteIndex } from "../story/tools/noteIndex";

type Output = Partial<GeneratedStoryFields> & {
  overviewFacts?: GroundedFact[];
  sectionFacts?: GroundedFact[];
};

// Checkpoints and final stories use different forms for sourced paragraphs.
// Never copy the job, source lyric, word token, owner or arbitrary input fields.
export function draftOutput(checkpoint: StoryCheckpoint): Output {
  return {
    overview: checkpoint.overview?.value,
    overviewFacts: checkpoint.overview?.groundedFacts,
    lyricTranslations: checkpoint.lyricTranslations,
    wordNotes: checkpoint.wordNotes,
    sectionBreaks: checkpoint.sectionBreaks,
    sectionNotes: checkpoint.sectionNotes?.value,
    sectionFacts: checkpoint.sectionNotes?.groundedFacts,
  };
}

// A single-line report needs only the AI output attached to that line.
// A whole-story report retains the generated reading, including citations,
// even after the original draft expires or a new revision replaces it.
export function reportedOutput(source: Output, line?: number, count = source.lyricTranslations?.length ?? Infinity) {
  const whole = line === undefined;
  const breaks = source.sectionBreaks ?? [];
  const section = whole ? undefined : noteIndex(breaks, line, count);
  const overview = whole && source.overview;
  const overviewFacts = whole ? source.overviewFacts ?? source.generation?.overview?.groundedFacts : undefined;
  const sectionFacts = (source.sectionFacts ?? source.generation?.sectionNotes?.groundedFacts ?? [])
    .filter(fact => whole || fact.sectionIndex === section);
  const sections = (source.sectionNotes ?? []).flatMap((note, index) =>
    note && note !== "null" && (whole || section === index) ? [{ index, note }] : []);
  const translations = (source.lyricTranslations ?? []).flatMap((translation, index) =>
    translation && (whole || line === index) ? [{ index, translation }] : []);
  const explanations = (source.wordNotes ?? []).flatMap(({ lyricIndex, note }) =>
    note && (whole || lyricIndex === line) ? [{ index: lyricIndex, note }] : []);
  const output = {
    ...(overview && { overview }),
    ...(overviewFacts?.length && { overviewFacts }),
    ...(sections.length && { sections, ...(whole && { breaks }) }),
    ...(sectionFacts.length && { sectionFacts }),
    ...(translations.length && { translations }),
    ...(explanations.length && { explanations }),
  };
  return Object.keys(output).length ? output : undefined;
}
