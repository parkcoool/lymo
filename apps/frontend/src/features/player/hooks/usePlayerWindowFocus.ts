import { createContext, useContext, useEffect, useState } from "react";
import { AppState } from "react-native";

// Keep this listener on the route. The player itself remounts as the song
// resolves, including when the user has pulled down the Android media controls.
export const PlayerWindowFocus = createContext(true);

export function useObserveWindowFocus() {
  const [focused, setFocused] = useState(true);
  useEffect(() => {
    const blur = AppState.addEventListener("blur", () => setFocused(false));
    const focus = AppState.addEventListener("focus", () => setFocused(true));
    return () => {
      blur.remove();
      focus.remove();
    };
  }, []);
  return focused;
}

export default function usePlayerWindowFocus() {
  return useContext(PlayerWindowFocus);
}
