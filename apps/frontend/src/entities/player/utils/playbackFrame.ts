import type { PlaybackClockInfo } from "modules/media-notification-listener";

type Timeline = readonly { lyric: { start: number; end: number } }[];

export interface PlaybackFrame {
  sessionKey: string;
  activeIndex: number;
  bucketIndex?: number;
  seekVersion: number;
}

export interface PlaybackSample {
  position: number;
  sampledAt: number;
  frame: PlaybackFrame;
}

export function reactionTime(
  clock: PlaybackClockInfo,
  expectedSessionKey: string,
  durationSeconds: number
) {
  if (!clock.hasSession || clock.sessionKey !== expectedSessionKey || !clock.isPlaying ||
    clock.position === null || !Number.isFinite(clock.position)) return undefined;
  const seconds = clock.position / 1000;
  return seconds >= 0 && seconds < durationSeconds ? seconds : undefined;
}

/** Sample at 10 Hz. Keep the same frame until the screen actually changes. */
export function samplePlayback(
  previous: PlaybackSample | undefined,
  clock: PlaybackClockInfo,
  expectedSessionKey: string,
  now: number,
  rows: Timeline,
  delaySeconds: number,
  durationSeconds: number
): PlaybackSample | undefined {
  if (!clock.hasSession || clock.sessionKey !== expectedSessionKey ||
    clock.position === null || !Number.isFinite(clock.position) || clock.position < 0) return undefined;

  const { position, sessionKey } = clock;
  const last = previous?.frame.sessionKey === sessionKey ? previous : undefined;
  const before = last?.frame;
  const seek = last && (position < last.position - 200 ||
    position - last.position > (now - last.sampledAt) * Math.max(1, clock.playbackSpeed) + 500);
  const seekVersion = (before?.seekVersion ?? 0) + (seek ? 1 : 0);
  const time = position / 1000 + delaySeconds;
  const activeIndex = rows.findIndex(({ lyric }) => lyric.start <= time && time < lyric.end);
  const seconds = reactionTime(clock, expectedSessionKey, durationSeconds);
  const bucketIndex = seconds === undefined ? undefined : Math.floor(seconds / 5);
  const frame = before && before.activeIndex === activeIndex &&
    before.bucketIndex === bucketIndex && before.seekVersion === seekVersion
    ? before
    : { sessionKey, activeIndex, bucketIndex, seekVersion };
  return { frame, position, sampledAt: now };
}
