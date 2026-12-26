import { ErrorBoundaryProps, useLocalSearchParams } from "expo-router";

import { ReadingActivity } from "@/entities/activity/ReadingActivity";
import { useDeviceMediaStore } from "@/entities/deviceMedia/models/deviceMediaStore";
import ErrorIndicator from "@/features/player/components/ErrorIndicator";
import PlayerPage from "@/features/player/components/PlayerPage";

export default function Page() {
  const { source, trackId } = useLocalSearchParams<{ source?: string; trackId?: string }>();
  const { deviceMedia } = useDeviceMediaStore();
  const entry = trackId || (source === "device" && deviceMedia?.sessionKey);
  const page = <PlayerPage source={source} trackId={trackId} />;
  return entry ? <ReadingActivity key={entry}>{page}</ReadingActivity> : page;
}

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <ErrorIndicator {...props} />;
}
