import { useLocalSearchParams } from "expo-router";
import { useEffect } from "react";

import { localActivity } from "@/entities/activity/activityStore";
import ErrorIndicator from "@/features/player/components/ErrorIndicator";
import PlayerView from "@/features/player/components/PlayerView";
import { sampleStory, sampleTrack } from "@/features/player/sample";
import { readingLine } from "@/features/player/utils/readingLine";

export default function Page() {
  const { line } = useLocalSearchParams<{ line?: string }>();
  useEffect(() => { localActivity("example"); }, []);
  return <PlayerView track={sampleTrack} story={sampleStory} sample initialLine={readingLine(line)} />;
}

export { ErrorIndicator as ErrorBoundary };
