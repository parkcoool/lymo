import type { Track } from "@lymo/schemas/doc";

import { useUserStore } from "@/entities/auth/model/userStore";
import { useSettingStore } from "@/entities/setting/models/settingStore";
import useRequestStoryQuery from "@/entities/story/hooks/useRequestStoryQuery";
import { getStoryPresentation, type PlayableStory } from "@/entities/story/utils/storyPresentation";
import type { DeviceMedia } from "@/shared/types/DeviceMedia";

import ErrorIndicator from "../ErrorIndicator";
import PlayerView from "../PlayerView";

interface StoryRequestProps {
  track: { id: string; data: Track };
  deviceMedia?: DeviceMedia;
  savedStory: PlayableStory | null;
}

export default function StoryRequest({ track, deviceMedia, savedStory }: StoryRequestProps) {
  const { user } = useUserStore();
  const { setting } = useSettingStore();
  const { data, error, isFetching, retry } = useRequestStoryQuery(
    track,
    setting.language,
    user?.uid ?? "",
    savedStory === null || savedStory.data.sectionNotesStatus === "FAILED"
  );
  const result = getStoryPresentation(savedStory, data, isFetching);
  const retryAll = () => retry({ mode: "all" });
  const sectionNotesAttempt = result.story?.data.sectionNotesAttempt;
  const retrySectionNotes = sectionNotesAttempt
    ? () => retry({ mode: "sectionNotes", attempt: sectionNotesAttempt })
    : undefined;

  if (error && !result.hasReadableResult) {
    return <ErrorIndicator error={error} retrying={isFetching} retry={retryAll} />;
  }

  return (
    <PlayerView
      deviceMedia={deviceMedia}
      track={track}
      story={result.story}
      isCompleted={result.isStored}
      overviewReady={result.overviewReady || (!!error && !isFetching)}
      generation={{
        translationsReady: result.translationsReady,
        sectionNotesStatus: result.sectionNotesStatus,
        requestFailed: !!error && !result.isStored && !isFetching,
        retryAll,
        retrySectionNotes,
      }}
    />
  );
}
