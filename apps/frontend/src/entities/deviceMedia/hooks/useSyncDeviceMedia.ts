import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore } from "react";

import MediaNotificationListenerModule, { type MediaSessionInfo } from "modules/media-notification-listener";

import { useDeviceMediaStore } from "@/entities/deviceMedia/models/deviceMediaStore";
import { isAppInForeground, subscribeToAppState } from "@/shared/utils/appForeground";

import useCheckNotificationListenerPermission from "./useCheckNotificationListenerPermission";

export default function useSyncDeviceMedia() {
  const { setData, setObservationError, setObserving, observationAttempt } = useDeviceMediaStore();
  const foreground = useSyncExternalStore(subscribeToAppState, isAppInForeground);
  const granted = useCheckNotificationListenerPermission(foreground);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!granted) {
      setData(null);
      setObserving(false);
      return;
    }
    if (!foreground) {
      // Keep the player mounted. Its queries stay paused until a fresh
      // foreground snapshot confirms which session is playing.
      setObserving(true);
      return;
    }

    let active = true;
    const handleSession = (session: MediaSessionInfo) => {
      if (!active || !isAppInForeground()) return;
      if (
        !session.hasSession ||
        !session.title?.trim() ||
        !session.artist?.trim() ||
        typeof session.durationInMs !== "number" ||
        !Number.isFinite(session.durationInMs) ||
        session.durationInMs < 1000
      ) {
        setData(null);
        return;
      }

      setData({
        sessionKey: session.sessionKey,
        title: session.title.trim(),
        artist: session.artist.trim(),
        manualOnly: session.manualOnly,
        album: session.album || null,
        albumArtBase64: session.albumArtBase64 ?? undefined,
        albumTone: session.albumTone ?? undefined,
        durationInSeconds: Math.floor(session.durationInMs / 1000),
      });
    };

    setObserving(true);
    const subscription = MediaNotificationListenerModule.addListener("onMediaSessionChanged", handleSession);
    async function start() {
      try {
        await MediaNotificationListenerModule.startObservingMediaSession();
        if (!active || !isAppInForeground()) return;
        handleSession(MediaNotificationListenerModule.getCurrentMediaSession());
        setObservationError(false);
      } catch {
        if (!active || !isAppInForeground()) return;
        setData(null);
        setObservationError(true);
        void queryClient.invalidateQueries({ queryKey: ["notification-listener-permission"] });
      } finally {
        if (active) setObserving(false);
      }
    }
    void start();

    return () => {
      active = false;
      // A disabled query may still have a retry waiting for foreground focus.
      // Re-enable it only after start() confirms the media session again.
      void queryClient.cancelQueries({ queryKey: ["retrieve-track"] });
      subscription.remove();
      MediaNotificationListenerModule.stopObservingMediaSession();
    };
  }, [foreground, granted, observationAttempt, queryClient, setData, setObservationError, setObserving]);
}
