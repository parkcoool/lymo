import { ErrorBoundaryProps, useLocalSearchParams } from "expo-router";

import ErrorIndicator from "@/features/player/components/ErrorIndicator";
import PlayerPage from "@/features/player/components/PlayerPage";
import { PlayerWindowFocus, useObserveWindowFocus } from "@/features/player/hooks/usePlayerWindowFocus";

export default function Page() {
  const { source, trackId } = useLocalSearchParams<{ source?: string; trackId?: string }>();
  const focused = useObserveWindowFocus();
  return (
    <PlayerWindowFocus.Provider value={focused}>
      <PlayerPage source={source} trackId={trackId} />
    </PlayerWindowFocus.Provider>
  );
}

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <ErrorIndicator {...props} />;
}
