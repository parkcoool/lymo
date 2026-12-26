const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  nextPlaybackDelay, reactionTime, samplePlayback,
} = require("../../apps/frontend/src/entities/player/utils/playbackFrame.ts");

const clock = (position, overrides = {}) => ({
  hasSession: true, sessionKey: "A", isPlaying: true, playbackSpeed: 1, position, ...overrides,
});
const lines = Array.from({ length: 20 }, (_, index) => ({
  lyric: { start: index * 3, end: (index + 1) * 3 },
}));
const read = (previous, session, now, delay = 0) =>
  samplePlayback(previous, session, "A", now, lines, delay, 60);

test("instrumentals keep line progress without highlighting old lyrics, even after a seek", () => {
  const rows = [3, 9, 14].map(start => ({ lyric: { start, end: start + 2 } }));
  const readAt = (ms, before, delay = 0) => samplePlayback(before, clock(ms), "A", ms, rows, delay, 60);
  const intro = readAt(1100);
  assert.equal(intro.frame.progressIndex, -1);
  const verse = readAt(4200, intro);
  assert.equal(verse.frame.activeIndex, 0);
  const gap = readAt(5700, verse);
  assert.equal(gap.frame.activeIndex, -1);
  assert.equal(gap.frame.progressIndex, 0);
  const skipped = readAt(12300, gap);
  assert.equal(skipped.frame.activeIndex, -1);
  assert.equal(skipped.frame.progressIndex, 1);
  assert.equal(readAt(12500, skipped).frame, skipped.frame);
  assert.equal(readAt(12500, skipped, 2).frame.progressIndex, 2);
  assert.equal(readAt(16500, skipped).frame.progressIndex, 2);
  assert.equal(readAt(200, skipped).frame.progressIndex, -1);
});

test("600 clock samples publish only 28 distinct lyric or reaction frames", () => {
  let previous;
  let changes = 0;
  for (let ms = 0; ms < 60_000; ms += 100) {
    const current = read(previous, clock(ms), ms);
    if (current.frame !== previous?.frame) changes++;
    assert.equal(current.frame.activeIndex, Math.floor(ms / 3000));
    assert.equal(current.frame.bucketIndex, Math.floor(ms / 5000));
    assert.equal(current.frame.seekVersion, 0);
    previous = current;
  }
  assert.equal(changes, 28);
  assert.equal(previous.position, 59_900);
});

test("lyric offset, pause, a gap and the track end never shift reaction timestamps", () => {
  const before = read(undefined, clock(4900), 0);
  const delayed = read(before, clock(4900), 100, 1.1);
  assert.equal(delayed.frame.activeIndex, 2);
  assert.equal(delayed.frame.bucketIndex, 0);
  assert.equal(reactionTime(clock(5017), "A", 60), 5.017);
  const paused = read(delayed, clock(4900, { isPlaying: false }), 200, 1.1);
  assert.equal(paused.frame.activeIndex, 2);
  assert.equal(paused.frame.bucketIndex, undefined);
  assert.equal(paused.frame.isPlaying, false);
  const resumed = read(paused, clock(5000), 300);
  assert.equal(resumed.frame.bucketIndex, 1);
  assert.equal(resumed.frame.isPlaying, true);
  assert.equal(read(undefined, clock(300), 0, -1).frame.activeIndex, -1);
  assert.equal(read(undefined, clock(60_000), 0).frame.activeIndex, -1);
  assert.equal(reactionTime(clock(60_000), "A", 60), undefined);
  assert.equal(reactionTime(clock(4900, { isPlaying: false }), "A", 60), undefined);
});

test("seeking resets the emoji queue even inside the same line, normal playback does not", () => {
  const initial = read(undefined, clock(0), 0);
  const fast = read(initial, clock(1600, { playbackSpeed: 2 }), 800);
  assert.equal(fast.frame, initial.frame);
  const back = read(fast, clock(500), 900);
  assert.equal(back.frame.seekVersion, 1);
  const forward = read(back, clock(2200), 1000);
  assert.equal(forward.frame.seekVersion, 2);
  const other = samplePlayback(forward, clock(2200, { sessionKey: "B" }), "B", 1100, lines, 0, 60);
  assert.equal(other.frame.sessionKey, "B");
  assert.equal(other.frame.seekVersion, 0);
});

test("missing, stale and invalid playback cannot update a line or send a reaction", () => {
  const initial = read(undefined, clock(500), 0);
  for (const invalid of [
    clock(800, { sessionKey: "B" }), clock(800, { hasSession: false }),
    clock(null), clock(-1), clock(NaN), clock(Infinity),
  ]) {
    assert.equal(read(initial, invalid, 300), undefined);
    assert.equal(reactionTime(invalid, "A", 60), undefined);
  }
});

test("wake at the nearest lyric or bucket boundary, including offset, gaps and twofold speed", () => {
  assert.equal(nextPlaybackDelay(clock(0), lines, 0), 500);
  assert.equal(nextPlaybackDelay(clock(2870), lines, 0), 130);
  assert.equal(nextPlaybackDelay(clock(2750, { playbackSpeed: 2 }), lines, 0.15), 50);
  assert.equal(nextPlaybackDelay(clock(4910), lines, 0.8), 90);
  assert.equal(nextPlaybackDelay(clock(1), lines, -0.12), 119);
  assert.equal(nextPlaybackDelay(clock(2999), lines, 0), 32);
  assert.equal(nextPlaybackDelay(clock(999, { isPlaying: false }), lines, 0), 2000);
  assert.equal(nextPlaybackDelay({ hasSession: false }, lines, 0), 500);
  assert.equal(nextPlaybackDelay(clock(null), lines, 0), 500);
  assert.equal(nextPlaybackDelay(clock(500, { playbackSpeed: NaN }), lines, 0), 500);
});

test("adaptive clock keeps every visual transition with 80% fewer reads on a 60 second timeline", () => {
  let samples = 0;
  let changes = 0;
  let previous;
  for (let ms = 0; ms < 60_000; ms += nextPlaybackDelay(clock(ms), lines, 0)) {
    const current = read(previous, clock(ms), ms);
    samples++;
    if (current.frame !== previous?.frame) changes++;
    previous = current;
  }
  assert.equal(changes, 28);
  assert.equal(samples, 120);
});

test("use the same clock for offset boundaries, and poll rewind without allowing reactions", () => {
  const rows = [{ lyric: { start: 0.8, end: 1.1 } }];
  assert.equal(nextPlaybackDelay(clock(645), rows, 0.1), 55);
  assert.equal(samplePlayback(undefined, clock(700), "A", 0, rows, 0.1, 60).frame.activeIndex, 0);
  const rewind = clock(811, { isPlaying: false, isMoving: true, playbackSpeed: -2 });
  assert.equal(nextPlaybackDelay(rewind, rows, 0), 100);
  assert.equal(reactionTime(rewind, "A", 60), undefined);
});
