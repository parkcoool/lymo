import { createContext, createElement, useContext, useEffect, useState, type ReactNode } from "react";
import { AppState } from "react-native";

// The notification shade can cover the app before the player even mounts.
const WindowFocus = createContext(true);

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

export function WindowFocusProvider({ children }: { children: ReactNode }) {
  const focused = useObserveWindowFocus();
  return createElement(WindowFocus.Provider, { value: focused }, children);
}

export default function useWindowFocus() {
  return useContext(WindowFocus);
}
