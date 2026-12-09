import { useIsFocused } from "@react-navigation/native";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { AppState } from "react-native";

import MediaNotificationListenerModule from "modules/media-notification-listener";

interface PlaybackClock {
  sessionKey: string;
  position: number;
  isPlaying: boolean;
  seekVersion: number;
}

export default function usePlaybackClock(expectedSessionKey?: string) {
  const [clock, setClock] = useState<PlaybackClock>();
  const queryClient = useQueryClient();
  const focused = useIsFocused();

  useEffect(() => {
    if (!expectedSessionKey || !focused) return;

    let previousPosition: number | undefined;
    let previousTime = 0;
    let seekVersion = 0;

    const clearClock = () => {
      previousPosition = undefined;
      seekVersion++;
      setClock(undefined);
    };

    const update = () => {
      if (AppState.currentState !== "active") {
        if (previousPosition !== undefined) clearClock();
        return;
      }

      try {
        const session = MediaNotificationListenerModule.getCurrentPlaybackClock();
        if (
          !session.hasSession ||
          session.sessionKey !== expectedSessionKey ||
          session.position === null
        ) {
          if (previousPosition !== undefined) clearClock();
          return;
        }

        const { position, isPlaying } = session;
        const now = performance.now();
        const estimatedDelta = (now - previousTime) * Math.max(1, session.playbackSpeed);
        if (
          previousPosition !== undefined &&
          (position < previousPosition - 200 ||
            position - previousPosition > estimatedDelta + 500)
        ) {
          seekVersion++;
        }
        previousPosition = position;
        previousTime = now;

        setClock((old) => {
          if (
            old?.sessionKey === expectedSessionKey &&
            old.position === position &&
            old.isPlaying === isPlaying &&
            old.seekVersion === seekVersion
          ) {
            return old;
          }
          return {
            sessionKey: expectedSessionKey,
            position,
            isPlaying,
            seekVersion,
          };
        });
      } catch {
        clearClock();
        clearInterval(interval);
        void queryClient.invalidateQueries({ queryKey: ["notification-listener-permission"] });
      }
    };

    const interval = setInterval(update, 100);
    update();

    return () => {
      clearInterval(interval);
      clearClock();
    };
  }, [expectedSessionKey, focused, queryClient]);

  return focused && clock?.sessionKey === expectedSessionKey ? clock : undefined;
}
