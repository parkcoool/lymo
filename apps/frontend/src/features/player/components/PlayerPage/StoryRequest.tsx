import type { Track } from "@lymo/schemas/doc";
import type { Language } from "@lymo/schemas/shared";

import { useUserStore } from "@/entities/auth/model/userStore";
import useRequestStoryQuery from "@/entities/story/hooks/useRequestStoryQuery";
import { getStoryPresentation, type PlayableStory } from "@/entities/story/utils/storyPresentation";
import type { DeviceMedia } from "@/shared/types/DeviceMedia";

import PlayerView from "../PlayerView";

interface StoryRequestProps {
  track: { id: string; data: Track };
  deviceMedia?: DeviceMedia;
  savedStory: PlayableStory | null | undefined;
  selectedStoryId?: string;
  language: Language;
  initialLine?: number;
}

export default function StoryRequest({ track, deviceMedia, savedStory, selectedStoryId, language, initialLine }: StoryRequestProps) {
  const { user } = useUserStore();
  // A few old records contain only a written overview. They remain useful
  // even when no line is available to translate or synchronize.
  const hasLyrics = Object.values(track.data.lyrics).some(lines => !!lines?.length);
  const { data, error, isFetching, retry } = useRequestStoryQuery(
    track,
    language,
    user?.uid ?? "",
    hasLyrics && (savedStory === null || savedStory?.data.sectionNotesStatus === "FAILED")
  );
  const lookup = savedStory === undefined;
  const result = getStoryPresentation(savedStory ?? null, lookup || !hasLyrics ? undefined : data, isFetching);
  const retryAll = () => retry({ mode: "all" });
  const sectionNotesAttempt = result.story?.data.sectionNotesAttempt;
  const retrySectionNotes = sectionNotesAttempt
    ? () => retry({ mode: "sectionNotes", attempt: sectionNotesAttempt })
    : undefined;

  return (
    <PlayerView
      language={language}
      selectedStoryId={selectedStoryId}
      initialLine={initialLine}
      deviceMedia={deviceMedia}
      track={track}
      story={result.story}
      isCompleted={result.isStored}
      openingVisible={result.openingVisible}
      overviewReady={result.overviewReady || (!hasLyrics && !lookup) || (!!error && !isFetching)}
      generation={lookup || !hasLyrics ? undefined : {
        translationsReady: result.translationsReady,
        sectionNotesStatus: result.sectionNotesStatus,
        requestFailed: !!error && !result.isStored && !isFetching,
        error: error ?? undefined,
        retryAll,
        retrySectionNotes,
      }}
    />
  );
}
