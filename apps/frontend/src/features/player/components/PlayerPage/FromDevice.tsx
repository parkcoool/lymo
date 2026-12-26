import { useRecognitionResult } from "@/entities/activity/ReadingActivity";
import useRetrieveTrack from "@/entities/track/hooks/useRetrieveTrack";
import KnownError from "@/shared/errors/KnownError";
import { useSyncStore } from "@/shared/models/syncStore";
import type { DeviceMedia } from "@/shared/types/DeviceMedia";

import ErrorIndicator from "../ErrorIndicator";
import PlayerView from "../PlayerView";

import FromManual from "./FromManual";

export default function FromDevice(deviceMedia: DeviceMedia) {
  const { title, artist, durationInSeconds } = deviceMedia;
  const { isSynced } = useSyncStore();
  const { data: track, error, errorUpdateCount, isFetching, refetch } = useRetrieveTrack({ title, artist, durationInSeconds });

  const miss = error instanceof KnownError && ["EXTERNAL_TRACK_NOT_FOUND", "EXTERNAL_LYRICS_NOT_FOUND", "LYRICS_NOT_FOUND"].includes(error.code);
  const retryRecognition = useRecognitionResult(track ? "identified" : error && !isFetching ? miss ? "unknown" : "lookupError" : undefined, errorUpdateCount);

  if (!track && error) {
    return (
      <ErrorIndicator
        suggestion={{ title, artist }}
        error={error}
        retrying={isFetching}
        retry={async () => {
          retryRecognition?.();
          await refetch();
        }}
      />
    );
  }
  if (!track) return <PlayerView deviceMedia={deviceMedia} isCompleted={false} />;

  return (
    <FromManual
      key={track.id}
      trackId={track.id}
      resolvedTrack={track}
      deviceMedia={isSynced ? deviceMedia : undefined}
    />
  );
}
