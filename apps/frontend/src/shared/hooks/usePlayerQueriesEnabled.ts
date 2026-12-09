import { useIsFocused } from "@react-navigation/native";
import { useSyncExternalStore } from "react";

import { isAppInForeground, subscribeToAppState } from "@/shared/utils/appForeground";

export default function usePlayerQueriesEnabled() {
  const focused = useIsFocused();
  const foreground = useSyncExternalStore(subscribeToAppState, isAppInForeground);
  return focused && foreground;
}
