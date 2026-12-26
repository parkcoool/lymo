import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";

import MediaNotificationListenerModule from "modules/media-notification-listener";

import type { LyricRow } from "@/entities/player/ui/Lyrics/Lyrics";
import {
  reactionTime, samplePlayback, type PlaybackFrame, type PlaybackSample,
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
    const update = () => {
      if (!isAppInForeground()) return;
      try {
        const sample = samplePlayback(
          last.current, MediaNotificationListenerModule.getCurrentPlaybackClock(),
          sessionKey, performance.now(), rows, delaySeconds, durationSeconds
        );
        if (sample?.frame !== last.current?.frame) setFrame(sample?.frame);
        last.current = sample;
      } catch {
        last.current = undefined;
        setFrame(undefined);
        clearInterval(interval);
        void queryClient.invalidateQueries({ queryKey: ["notification-listener-permission"] });
      }
    };
    const interval = setInterval(update, 100);
    update();
    return () => clearInterval(interval);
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
