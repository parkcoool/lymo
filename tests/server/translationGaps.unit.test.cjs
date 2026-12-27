const assert = require("node:assert/strict");
const { test } = require("node:test");
const { complete, targets, eligible, fillGaps } = require("../../scripts/complete-story-gaps.cjs");

const target = { storyId: "story", trackId: "track", updatedAt: "2025-01-02T00:00:00.000Z" };
const story = {
  trackId: "track", updatedAt: target.updatedAt, language: "ko", userId: "bot",
  overview: "안내", lyricsProvider: "lrclib", lyricTranslations: ["기존 문장", null, null, null],
};
const rows = ["Previously translated", "Time to take the old bridge", "♥", "그대로"].map((text, i) =>
  ({ start: i, end: i + 1, text }));
const track = { lyrics: { lrclib: rows } };
const output = ["대체 문장", "이제 옛 다리를 건너야 해", "하트", "한국어"];

test("a fill needs an explicit bounded list and never targets personal, outdated or untimed stories", () => {
  assert.deepEqual(targets([target]), [target]);
  for (const list of [[], [target, target], [{}], [{ ...target, updatedAt: null }], [{ ...target, storyId: "other/id" }]]) {
    assert.throws(() => targets(list));
  }
  assert.equal(eligible(story, track, target), rows);
  for (const update of [
    { language: "en" }, { userId: "someone" }, { trackId: "wrong" }, { updatedAt: "new" }, { overview: "" },
    { lyricTranslations: [] }, { lyricsProvider: "none" },
  ]) assert.equal(eligible({ ...story, ...update }, track, target), undefined);
  assert.equal(eligible(story, { ...track, lyricsTiming: "plain" }, target), undefined);
  assert.equal(eligible(story, { lyrics: { lrclib: rows.map(row => ({ ...row, end: 0 })) } }, target), undefined);
});

test("only null cells with foreign text and a usable Korean result are filled", () => {
  const input = structuredClone(story.lyricTranslations);
  const patch = fillGaps(rows, input, output);
  assert.deepEqual(patch.indices, [1]);
  assert.deepEqual(patch.values, [input[0], output[1], null, null]);
  assert.deepEqual(input, story.lyricTranslations);
  for (const value of [null, "  ", "bad", "<b>문자</b>", "https://호스트", "한".repeat(701)]) {
    assert.deepEqual(fillGaps(rows, input, [null, value, null, null]).indices, []);
  }
  assert.throws(() => fillGaps(rows, input, output.slice(1)));
});

test("dry runs are read only and races on either source preserve both documents", async () => {
  const stamp = { isEqual: other => other === stamp };
  const changed = { isEqual: () => false };
  const snapshot = value => ({ data: () => value, updateTime: stamp });
  const pair = [snapshot(story), snapshot(track)];
  const writes = [];
  let latest = pair;
  const db = {
    collection: name => ({ doc: id => name + "/" + id }),
    getAll: async () => pair,
    runTransaction: async run => run({ getAll: async () => latest, update: (ref, value) => writes.push({ ref, value }) }),
  };
  const flow = {
    needsTranslation: text => text.includes("bridge"),
    generateLyricsTranslationsFlow: async data => {
      assert.equal(data.config.language, "ko");
      assert.equal(data.lyrics, rows);
      return output;
    },
    model: { promptVersion: "fixture" },
  };
  assert.equal((await complete(db, target, flow, false)).state, "preview");
  for (const i of [0, 1]) {
    latest = [...pair];
    latest[i] = { ...latest[i], updateTime: changed };
    assert.equal((await complete(db, target, flow, true)).state, "changed");
  }
  assert.equal(writes.length, 0);
  latest = pair;
  assert.equal((await complete(db, target, flow, true)).state, "filled");
  assert.equal(writes.length, 1);
  assert.equal(writes[0].ref, "stories/story");
  const patch = writes[0].value;
  assert.deepEqual(Object.keys(patch).sort(), ["lastTranslationFill", "lyricTranslations", "updatedAt"]);
  assert.deepEqual(patch.lastTranslationFill.indices, [1]);
  assert.equal(patch.lastTranslationFill.previousVersion, target.updatedAt);
  assert.deepEqual(patch.lyricTranslations, [story.lyricTranslations[0], output[1], null, null]);
  pair[0] = snapshot({ ...story, ...patch });
  assert.equal((await complete(db, target, flow, true)).state, "ineligible");
  assert.equal(writes.length, 1);
});
