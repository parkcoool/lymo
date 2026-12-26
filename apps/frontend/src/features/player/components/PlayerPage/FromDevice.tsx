import useRetrieveTrack from "@/entities/track/hooks/useRetrieveTrack";
import { useSyncStore } from "@/shared/models/syncStore";
import type { DeviceMedia } from "@/shared/types/DeviceMedia";

import ErrorIndicator from "../ErrorIndicator";
import PlayerView from "../PlayerView";

import FromManual from "./FromManual";

export default function FromDevice(deviceMedia: DeviceMedia) {
  const { title, artist, durationInSeconds } = deviceMedia;
  const { isSynced } = useSyncStore();
  const { data: track, error, isFetching, refetch } = useRetrieveTrack({ title, artist, durationInSeconds });

  if (!track && error) {
    return (
      <ErrorIndicator
        suggestion={{ title, artist }}
        error={error}
        retrying={isFetching}
        retry={async () => void (await refetch())}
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
