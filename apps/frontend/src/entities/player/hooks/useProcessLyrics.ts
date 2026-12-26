import type { Track } from "@lymo/schemas/doc";
import { useMemo } from "react";

import type { PlayableStoryFields } from "@/entities/story/utils/storyPresentation";

import groupLyricsIntoSections from "../utils/groupLyricsIntoSections";

interface UseProcessLyricsParams {
  track?: Track;
  story?: PlayableStoryFields;
}

export default function useProcessLyrics({ track, story }: UseProcessLyricsParams) {
  const { lyricsProvider, sectionBreaks, lyricTranslations, sectionNotes, wordNotes } = story ?? {};
  const sectionFacts = story?.generation?.sectionNotes?.groundedFacts;
  const sources = track?.lyrics;
  // User and favorite stats can change while the same lines are on screen.
  return useMemo(() => {
    if (!sources) return [];
    const lyrics = lyricsProvider
      ? sources[lyricsProvider]
      : Object.values(sources).find((lines) => !!lines?.length);
    if (!lyrics) return [];

    return groupLyricsIntoSections({
      lyrics,
      sectionBreaks, lyricTranslations, sectionNotes, sectionFacts, wordNotes,
    });
  }, [sources, lyricsProvider, sectionBreaks, lyricTranslations, sectionNotes, sectionFacts, wordNotes]);
}
