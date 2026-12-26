import type { Track } from "@lymo/schemas/doc";
import { ERROR_CODES } from "@lymo/schemas/error";
import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";

import { retryTransient } from "@/core/callableRecovery";
import { useSettingStore } from "@/entities/setting/models/settingStore";
import getTrackById from "@/entities/story/apis/getTrackById";
import useStoryQuery from "@/entities/story/hooks/useStoryQuery";
import { readingLine } from "@/features/player/utils/readingLine";
import KnownError from "@/shared/errors/KnownError";
import usePlayerQueriesEnabled from "@/shared/hooks/usePlayerQueriesEnabled";
import type { DeviceMedia } from "@/shared/types/DeviceMedia";
import { runWhenForeground } from "@/shared/utils/appForeground";

import ErrorIndicator from "../ErrorIndicator";
import PlayerView from "../PlayerView";

import StoryRequest from "./StoryRequest";

interface FromManualProps {
  trackId: string;
  deviceMedia?: DeviceMedia;
  resolvedTrack?: { id: string; data: Track };
}

export default function FromManual({ trackId, deviceMedia, resolvedTrack }: FromManualProps) {
  const { setting } = useSettingStore();
  const params = useLocalSearchParams<{ language?: string; line?: string; storyId?: string }>();
  const manual = !resolvedTrack && !deviceMedia;
  const language = manual && (params.language === "en" || params.language === "ko") ? params.language : setting.language;
  const initialLine = manual ? readingLine(params.line) : undefined;
  const storyId = manual && typeof params.storyId === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(params.storyId)
    ? params.storyId : undefined;
  const isPlayerActive = usePlayerQueriesEnabled();
  const trackQuery = useQuery({
    queryKey: ["track-by-id", trackId],
    queryFn: ({ signal }) =>
      runWhenForeground(signal, async () => {
        const data = await getTrackById(trackId);
        if (!data) throw new KnownError(ERROR_CODES.TRACK_NOT_FOUND);
        return { id: trackId, data };
      }),
    enabled: !resolvedTrack && isPlayerActive,
    retry: retryTransient,
    staleTime: 5 * 60 * 1000,
  });
  const storyQuery = useStoryQuery({ trackId, language, storyId });
  const track = resolvedTrack ?? trackQuery.data;

  if (!track && trackQuery.error) {
    return (
      <ErrorIndicator
        error={trackQuery.error}
        retrying={trackQuery.isFetching}
        retry={async () => void (await trackQuery.refetch())}
      />
    );
  }
  if (storyQuery.error && storyQuery.data === undefined) {
    return (
      <ErrorIndicator
        error={storyQuery.error}
        suggestion={track ? { title: track.data.title, artist: track.data.artists[0] } : undefined}
        retrying={storyQuery.isFetching}
        retry={async () => void (await storyQuery.refetch())}
      />
    );
  }
  // A library link points to one edition. Its provider can differ from
  // the track default. Wait for the exact story before exposing any lines.
  if (track && (!storyId || storyQuery.data)) {
    return (
      <StoryRequest
        key={`${trackId}:${language}:${storyId ?? ""}`}
        language={language}
        initialLine={initialLine}
        track={track}
        deviceMedia={deviceMedia}
        savedStory={storyQuery.data}
      />
    );
  }

  return <PlayerView language={language} deviceMedia={deviceMedia} isCompleted={false} />;
}
