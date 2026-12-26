export interface PlaybackClock {
  sessionKey: string;
  position: number | null;
  lastPositionUpdateTime: number | null;
  playbackSpeed: number;
  isPlaying: boolean;
  isMoving: boolean;
}

export interface MediaSession extends PlaybackClock {
  packageName: string;
  title: string;
  artist: string;
  manualOnly: boolean;
  album: string;
  durationInMs: number;
  albumArtBase64: string | null;
  albumTone: string | null;
}

export type PlaybackClockInfo = { hasSession: false } | ({ hasSession: true } & PlaybackClock);
export type MediaSessionInfo = { hasSession: false } | ({ hasSession: true } & MediaSession);

export type MediaNotificationListenerModuleEvents = {
  onPlaybackClockChanged: (event: { sessionKey: string }) => void;
  onMediaSessionChanged: (mediaSessionInfo: MediaSessionInfo) => void;
};
