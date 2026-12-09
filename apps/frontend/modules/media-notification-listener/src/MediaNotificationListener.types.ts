export interface PlaybackClock {
  sessionKey: string;
  position: number | null;
  lastPositionUpdateTime: number | null;
  playbackSpeed: number;
  isPlaying: boolean;
}

export interface MediaSession extends PlaybackClock {
  packageName: string;
  title: string;
  artist: string;
  album: string;
  durationInMs: number;
  albumArtBase64: string | null;
}

export type PlaybackClockInfo = { hasSession: false } | ({ hasSession: true } & PlaybackClock);
export type MediaSessionInfo = { hasSession: false } | ({ hasSession: true } & MediaSession);

export type MediaNotificationListenerModuleEvents = {
  onMediaSessionChanged: (mediaSessionInfo: MediaSessionInfo) => void;
};
