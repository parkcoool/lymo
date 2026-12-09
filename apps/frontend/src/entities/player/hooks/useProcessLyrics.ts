import type { BaseStoryFields, GeneratedStoryFields, Track } from "@lymo/schemas/doc";
import { useMemo } from "react";

import groupLyricsIntoSections from "../utils/groupLyricsIntoSections";

interface UseProcessLyricsParams {
  track?: Track;
  story?: BaseStoryFields & Partial<GeneratedStoryFields>;
}

export default function useProcessLyrics({ track, story }: UseProcessLyricsParams) {
  return useMemo(() => {
    if (!track) return [];
    const lyrics = story
      ? track.lyrics[story.lyricsProvider]
      : Object.values(track.lyrics).find((lines) => !!lines?.length);
    if (!lyrics) return [];

    return groupLyricsIntoSections({
      lyrics,
      sectionBreaks: story?.sectionBreaks,
      lyricTranslations: story?.lyricTranslations,
      sectionNotes: story?.sectionNotes,
      sectionFacts: story?.generation?.sectionNotes?.groundedFacts,
      wordNotes: story?.wordNotes,
    });
  }, [track, story]);
}
