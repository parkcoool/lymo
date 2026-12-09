import { ErrorBoundaryProps, useLocalSearchParams } from "expo-router";

import ErrorIndicator from "@/features/player/components/ErrorIndicator";
import PlayerPage from "@/features/player/components/PlayerPage";

export default function Page() {
  const { source, trackId } = useLocalSearchParams<{ source?: string; trackId?: string }>();
  return <PlayerPage source={source} trackId={trackId} />;
}

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <ErrorIndicator {...props} />;
}
