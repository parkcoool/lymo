import type { Lyric } from "@lymo/schemas/shared";

type Timeline = { lyrics: Lyric[]; providerId?: number };
type Signature = { words: string; anchors: Map<string, number[]>; count: number };

// A short line contributes its actual length once. Longer lines already
// contribute one unit per overlapping four-character window.
function weight(key: string) {
  return key.length < 4 ? key.length : 1;
}

function wordsOf(text: string) {
  return text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu, "");
}

// A compilation often has the same recording with different punctuation,
// line breaks and offsets. Compare small pieces of text *at their times*.
// Keep all occurrences so a repeated chorus cannot match the entire song.
function signature({ lyrics }: Timeline): Signature {
  const anchors = new Map<string, number[]>();
  let words = "";
  let count = 0;
  for (const { text, start } of lyrics) {
    const line = wordsOf(text);
    words += line;
    // Keep short lines as complete, time-bound anchors. Otherwise one
    // shared intro can mask dozens of different short lines.
    const size = Math.min(4, line.length);
    for (let i = 0; size && i + size <= line.length; i++) {
      const key = line.slice(i, i + size);
      const times = anchors.get(key);
      if (times) times.push(start);
      else anchors.set(key, [start]);
      count += weight(key);
    }
  }
  return { words, anchors, count };
}

function agreement(a: Signature, b: Signature) {
  if (!a.count || !b.count) return 0;
  let hits = 0;
  let overlap = 0;
  let proximity = 0;
  for (const [key, left] of a.anchors) {
    const right = b.anchors.get(key);
    if (!right) continue;
    let j = 0;
    for (const time of left) {
      // When both releases have the same number of repeats, compare the
      // nth occurrence with the nth. Skipping ahead can hide a verse offset.
      if (left.length !== right.length) {
        while (j < right.length && right[j] < time - 2) j++;
      }
      if (j === right.length) break;
      const delta = Math.abs(right[j] - time);
      if (left.length === right.length || delta <= 2) j++;
      if (delta <= 2) {
        hits++;
        overlap += weight(key);
        proximity += weight(key) / (1 + delta);
      }
    }
  }
  // Very short snippets or two translations of a song are not evidence
  // that different editions can be merged.
  if (hits < 20 || (a.words !== b.words && hits < 64)) return 0;
  if (2 * overlap < 0.68 * (a.count + b.count)) return 0;
  return (overlap + proximity) / (a.count + b.count);
}

function providerOrder(a: Timeline, b: Timeline) {
  return (a.providerId ?? Infinity) - (b.providerId ?? Infinity);
}

// The caller first checks full title, version, credits and duration. A lower
// ranked result can corroborate a tie, never replace the best metadata tier.
// Always return one complete provider record, never mix or invent timings.
export function chooseTimeline<T extends Timeline>(top: T[], nearby: T[] = top): T | undefined {
  if (top.length <= 1) return top[0];
  const first = JSON.stringify(top[0].lyrics);
  if (top.every(entry => JSON.stringify(entry.lyrics) === first)) {
    return top.reduce((best, row) => providerOrder(row, best) < 0 ? row : best);
  }
  // LRCLIB currently serves pages of 20. Bound pairwise work independently
  // of the HTTP byte limit, and count each provider id at most once.
  if (nearby.length > 32) return;
  const ids = new Set<number>();
  const pool = nearby.filter(candidate => {
    // Anonymous copies cannot provide an independent vote in a conflict.
    if (candidate.providerId === undefined) return false;
    if (ids.has(candidate.providerId)) return false;
    ids.add(candidate.providerId);
    return true;
  }).sort(providerOrder);
  if (pool.length < 2) return;
  const eligible = new Set(top);
  const signatures = pool.map(signature);
  const scores = pool.map(() => ({ votes: 1, affinity: 0 }));
  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) {
      const strength = agreement(signatures[i], signatures[j]);
      if (!strength) continue;
      scores[i].votes++;
      scores[j].votes++;
      scores[i].affinity += strength;
      scores[j].affinity += strength;
    }
  }
  const choices = pool.map((candidate, i) => ({ candidate, ...scores[i] }))
    .filter(({ candidate, votes }) => eligible.has(candidate) && votes > pool.length / 2)
    .sort((a, b) => b.votes - a.votes || b.affinity - a.affinity ||
      providerOrder(a.candidate, b.candidate));
  return choices[0]?.candidate;
}

// Identical releases sometimes differ in trailing silence. When two copies
// disagree on the offset, a third copy may confirm the timing, but can never
// itself be selected. Require the same words on every line and an independent
// near-exact time match. Conflicting evidence still needs manual selection.
export function confirmedOffset<T extends Timeline>(top: T[], witnesses: Timeline[]): T | undefined {
  if (top.length !== 2 || !witnesses.length || witnesses.length > 32) return;
  const [a, b] = top;
  if (!a.providerId || !b.providerId || a.providerId === b.providerId || a.lyrics.length < 12) return;
  const lines = a.lyrics.map(row => wordsOf(row.text));
  const sameText = (entry: Timeline) => lines.length === entry.lyrics.length &&
    lines.every((text, i) => text === wordsOf(entry.lyrics[i].text));
  if (new Set(lines).size < 8 || !sameText(b)) return;
  const others = witnesses.filter(row =>
    row.providerId && row.providerId !== a.providerId && row.providerId !== b.providerId && sameText(row));
  const supported = top.filter(candidate => others.some(other => {
    const differences = candidate.lyrics.map((row, i) => Math.abs(row.start - other.lyrics[i].start));
    return differences.every(seconds => seconds <= 2) &&
      differences.filter(seconds => seconds <= 1).length >= 0.9 * differences.length;
  }));
  return supported.length === 1 ? supported[0] : undefined;
}
