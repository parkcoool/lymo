import type { PlaybackClockInfo } from "modules/media-notification-listener";

type Timeline = readonly { lyric: { start: number; end: number } }[];

export interface PlaybackFrame {
  sessionKey: string;
  activeIndex: number;
  progressIndex: number;
  isPlaying: boolean;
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

/**
 * Native clock events handle pauses and seeks. Between those events, aim for
 * the next lyric boundary or reaction bucket. A watchdog catches missing ticks.
 */
export function nextPlaybackDelay(
  clock: PlaybackClockInfo,
  rows: Timeline,
  delaySeconds: number
): number {
  if (!clock.hasSession) return 500;
  if (!clock.isPlaying) return clock.isMoving ? 100 : 2000;
  const { position, playbackSpeed } = clock;
  if (position == null || !Number.isFinite(position) || position < 0 ||
    !Number.isFinite(playbackSpeed) || playbackSpeed <= 0) return 500;
  const offset = position + Math.round(delaySeconds * 1000);
  let remaining = 5000 - (position % 5000);
  for (const { lyric } of rows) {
    const start = Math.round(lyric.start * 1000) - offset;
    const end = Math.round(lyric.end * 1000) - offset;
    if (start > 0 && start < remaining) remaining = start;
    if (end > 0 && end < remaining) remaining = end;
  }
  return Math.max(32, Math.min(500, Math.ceil(remaining / playbackSpeed)));
}

/** Keep the same frame until the screen actually changes. */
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

  const { position, sessionKey, isPlaying } = clock;
  const last = previous?.frame.sessionKey === sessionKey ? previous : undefined;
  const before = last?.frame;
  const seek = last && (position < last.position - 200 ||
    position - last.position > (now - last.sampledAt) * Math.max(1, clock.playbackSpeed) + 500);
  const seekVersion = (before?.seekVersion ?? 0) + (seek ? 1 : 0);
  const time = position + Math.round(delaySeconds * 1000);
  // Never highlight a line across silence. The footer can still show how far
  // through the lyrics we are, including after a seek into an instrumental.
  let activeIndex = -1;
  let progressIndex = -1;
  for (let index = 0; index < rows.length; index++) {
    const { lyric } = rows[index];
    if (!Number.isFinite(lyric.start) || Math.round(lyric.start * 1000) > time) continue;
    progressIndex = index;
    if (time < Math.round(lyric.end * 1000)) {
      activeIndex = index;
      break;
    }
  }
  const seconds = reactionTime(clock, expectedSessionKey, durationSeconds);
  const bucketIndex = seconds === undefined ? undefined : Math.floor(seconds / 5);
  const frame = before && before.activeIndex === activeIndex && before.progressIndex === progressIndex &&
    before.isPlaying === isPlaying &&
    before.bucketIndex === bucketIndex && before.seekVersion === seekVersion
    ? before
    : { sessionKey, activeIndex, progressIndex, isPlaying, bucketIndex, seekVersion };
  return { frame, position, sampledAt: now };
}
