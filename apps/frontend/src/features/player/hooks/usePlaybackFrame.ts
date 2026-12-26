import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";

import MediaNotificationListenerModule from "modules/media-notification-listener";

import type { LyricRow } from "@/entities/player/ui/Lyrics/Lyrics";
import {
  nextPlaybackDelay, reactionTime, samplePlayback, type PlaybackFrame, type PlaybackSample,
} from "@/entities/player/utils/playbackFrame";
import usePlayerQueriesEnabled from "@/shared/hooks/usePlayerQueriesEnabled";
import { isAppInForeground } from "@/shared/utils/appForeground";

export default function usePlaybackFrame(
  sessionKey: string | undefined,
  rows: LyricRow[],
  delaySeconds: number,
  durationSeconds: number
) {
  const enabled = usePlayerQueriesEnabled();
  const [frame, setFrame] = useState<PlaybackFrame>();
  const last = useRef<PlaybackSample | undefined>(undefined);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!sessionKey || !enabled) {
      last.current = undefined;
      setFrame(undefined);
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const update = () => {
      clearTimeout(timer);
      if (stopped || !isAppInForeground()) return;
      try {
        const clock = MediaNotificationListenerModule.getCurrentPlaybackClock();
        const sample = samplePlayback(
          last.current, clock,
          sessionKey, performance.now(), rows, delaySeconds, durationSeconds
        );
        if (sample?.frame !== last.current?.frame) setFrame(sample?.frame);
        last.current = sample;
        timer = setTimeout(update, nextPlaybackDelay(clock, rows, delaySeconds));
      } catch {
        stopped = true;
        last.current = undefined;
        setFrame(undefined);
        void queryClient.invalidateQueries({ queryKey: ["notification-listener-permission"] });
      }
    };
    const subscription = MediaNotificationListenerModule.addListener("onPlaybackClockChanged", (event) => {
      if (event.sessionKey === sessionKey) update();
    });
    update();
    return () => {
      stopped = true;
      clearTimeout(timer);
      subscription.remove();
    };
  }, [sessionKey, enabled, rows, delaySeconds, durationSeconds, queryClient]);

  // Tap time is independent of render cadence and the user's lyric offset.
  const getReactionTime = useCallback(() => {
    if (!sessionKey || !enabled || !isAppInForeground()) return undefined;
    try {
      return reactionTime(MediaNotificationListenerModule.getCurrentPlaybackClock(), sessionKey, durationSeconds);
    } catch {
      return undefined;
    }
  }, [sessionKey, enabled, durationSeconds]);

  return { frame: enabled && frame?.sessionKey === sessionKey ? frame : undefined, getReactionTime };
}
