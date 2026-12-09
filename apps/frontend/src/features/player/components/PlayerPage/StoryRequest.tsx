import type { Track } from "@lymo/schemas/doc";
import { useState } from "react";

import { useUserStore } from "@/entities/auth/model/userStore";
import { useSettingStore } from "@/entities/setting/models/settingStore";
import useRequestStoryQuery from "@/entities/story/hooks/useRequestStoryQuery";
import type { DeviceMedia } from "@/shared/types/DeviceMedia";

import ErrorIndicator from "../ErrorIndicator";
import PlayerView from "../PlayerView";

interface StoryRequestProps {
  track: { id: string; data: Track };
  deviceMedia?: DeviceMedia;
}

export default function StoryRequest({ track, deviceMedia }: StoryRequestProps) {
  const { user } = useUserStore();
  const { setting } = useSettingStore();
  const [retry, setRetry] = useState(false);
  const { data: story, error, isFetching, refetch } = useRequestStoryQuery(
    { trackId: track.id, language: setting.language, retry },
    user?.uid ?? ""
  );

  if (error) {
    return (
      <ErrorIndicator
        error={error}
        retrying={isFetching}
        retry={async () => {
          if (!retry) setRetry(true);
          else await refetch();
        }}
      />
    );
  }

  return (
    <PlayerView
      deviceMedia={deviceMedia}
      track={track}
      story={story ?? undefined}
      isCompleted={story?.status === "FINISHED"}
    />
  );
}
