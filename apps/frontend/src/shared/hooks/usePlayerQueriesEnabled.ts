import { useIsFocused } from "@react-navigation/native";
import { createContext, useContext, useSyncExternalStore } from "react";

import { isAppInForeground, subscribeToAppState } from "@/shared/utils/appForeground";

export const SessionConfirmed = createContext(true);

export default function usePlayerQueriesEnabled() {
  const focused = useIsFocused();
  const foreground = useSyncExternalStore(subscribeToAppState, isAppInForeground);
  const confirmed = useContext(SessionConfirmed);
  return focused && foreground && confirmed;
}
