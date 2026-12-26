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
  savedStory: PlayableStory | null;
  language: Language;
  initialLine?: number;
}

export default function StoryRequest({ track, deviceMedia, savedStory, language, initialLine }: StoryRequestProps) {
  const { user } = useUserStore();
  const { data, error, isFetching, retry } = useRequestStoryQuery(
    track,
    language,
    user?.uid ?? "",
    savedStory === null || savedStory.data.sectionNotesStatus === "FAILED"
  );
  const result = getStoryPresentation(savedStory, data, isFetching);
  const retryAll = () => retry({ mode: "all" });
  const sectionNotesAttempt = result.story?.data.sectionNotesAttempt;
  const retrySectionNotes = sectionNotesAttempt
    ? () => retry({ mode: "sectionNotes", attempt: sectionNotesAttempt })
    : undefined;

  return (
    <PlayerView
      language={language}
      initialLine={initialLine}
      deviceMedia={deviceMedia}
      track={track}
      story={result.story}
      isCompleted={result.isStored}
      overviewReady={result.overviewReady || (!!error && !isFetching)}
      generation={{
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
