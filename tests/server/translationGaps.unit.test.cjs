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

test("a reviewed foreign phrase can use other scripts, but digits and diacritics alone are not words", () => {
  const selected = { ...target, reviewedIndices: [1] };
  for (const [text, accepted] of [
    ["هنا تبدأ الرحلة", true], ["Старый мост", true], ["ขอบคุณมาก", true],
    ["١٢٣٤", false], ["한글뿐 ۞", false], ["\u064e\u064b", false], ["ㄱㄴㄷ", false], ["✨", false],
  ]) {
    const input = rows.map((row, i) => i === 1 ? { ...row, text } : row);
    assert.equal(!!eligible(story, { lyrics: { lrclib: input } }, selected), accepted);
    assert.deepEqual(fillGaps(input, story.lyricTranslations, output, new Set([1])).indices, accepted ? [1] : []);
  }
});

test("line reviews bound the update even if the model supplies extra translations", async () => {
  for (const reviewedIndices of [[], [1, 1], [300], [-1], [0.1], ["1"], null, {}]) {
    assert.throws(() => targets([{ ...target, reviewedIndices }]));
  }
  assert.throws(() => targets([{ ...target, reviewedIndex: [1] }]));
  for (const reviewedIndices of [[0], [1, 2], [3], [4]]) {
    assert.equal(eligible(story, track, { ...target, reviewedIndices }), undefined);
  }
  const [selected] = targets([{ ...target, reviewedIndices: [1] }]);
  const extra = rows.map((row, i) => i === 1 || i === 2 ? { ...row, text: "Wait" } : row);
  const snapshot = data => ({ data: () => data, updateTime: { isEqual: () => true } });
  const getAll = async () => [snapshot(story), snapshot({ ...track, lyrics: { lrclib: extra } })];
  const writes = [];
  const db = {
    collection: () => ({ doc: id => id }), getAll,
    runTransaction: async fn => fn({ getAll, update: (_, patch) => writes.push(patch) }),
  };
  const flow = {
    needsTranslation: () => false,
    generateLyricsTranslationsFlow: async () => ["새 번역", "기다려", "기다려", "기다려"],
    model: { promptVersion: "fixture" },
  };
  assert.equal((await complete(db, target, flow, true)).state, "complete");
  assert.equal((await complete(db, selected, flow, false)).state, "preview");
  assert.equal(writes.length, 0);
  assert.equal((await complete(db, selected, flow, true)).filled, 1);
  assert.deepEqual(writes[0].lyricTranslations, ["기존 문장", "기다려", null, null]);
  assert.deepEqual(writes[0].lastTranslationFill.indices, [1]);
  const sizes = [];
  flow.generateLyricsTranslationsFlow = async ({ lyrics }) => {
    sizes.push(lyrics.length);
    if (lyrics.length === 1) {
      assert.deepEqual(lyrics, [extra[1]]);
      return ["잠깐만"];
    }
    return [null, "Wait", "다른 번역", null];
  };
  assert.equal((await complete(db, selected, flow, true)).filled, 1);
  assert.deepEqual(sizes, [4, 1]);
  assert.deepEqual(writes[1].lyricTranslations, ["기존 문장", "잠깐만", null, null]);
  const alsoSecond = { ...selected, reviewedIndices: [1, 2] };
  assert.equal((await complete(db, alsoSecond, flow, false)).filled, 1);
  assert.deepEqual(sizes, [4, 1, 4]);
  extra[1].text = "지금 Wait";
  flow.generateLyricsTranslationsFlow = async ({ lyrics }) =>
    lyrics.length > 1 ? [null, "지금, ＷＡＩＴ!", null, null] : ["지금 기다려"];
  assert.equal((await complete(db, selected, flow, true)).filled, 1);
  assert.equal(writes[2].lyricTranslations[1], "지금 기다려");
  flow.generateLyricsTranslationsFlow = async ({ lyrics }) =>
    lyrics.length > 1 ? [null, "지금 Wait", null, null] : ["지금 wait"];
  assert.equal((await complete(db, selected, flow, true)).filled, 0);
  assert.equal(writes.length, 3);
});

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

test("two valid empty responses permit a single reviewed line retry but service errors do not", async () => {
  const snapshot = data => ({ data: () => data });
  const db = { collection: () => ({ doc: id => id }), getAll: async () => [snapshot(story), snapshot(track)] };
  const selected = { ...target, reviewedIndices: [1] };
  const sizes = [];
  class OmittedTranslationsError extends Error {}
  const flow = {
    OmittedTranslationsError,
    generateLyricsTranslationsFlow: async ({ lyrics }) => {
      sizes.push(lyrics.length);
      if (lyrics.length !== 1) throw new OmittedTranslationsError();
      assert.deepEqual(lyrics, [rows[1]]);
      return [output[1]];
    },
  };
  assert.deepEqual(await complete(db, selected, flow, false), { state: "preview", omissions: 1, filled: 1 });
  assert.deepEqual(sizes, [4, 1]);
  const outage = Object.assign(new Error("unavailable"), { code: "AI_GENERATION_FAILED" });
  flow.generateLyricsTranslationsFlow = async ({ lyrics }) => { sizes.push(lyrics.length); throw outage; };
  await assert.rejects(complete(db, selected, flow, false), outage);
  assert.deepEqual(sizes, [4, 1, 4]);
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

test("newly filled translations cannot be submitted as evidence for a previous preview", async () => {
  const { FieldValue } = require("firebase-admin/firestore");
  const snapshot = value => ({ data: () => value, updateTime: { isEqual: () => true } });
  const getAll = async () => [snapshot({ ...story, previewVersion: "old-preview" }), snapshot(track)];
  const writes = [];
  const db = {
    collection: () => ({ doc: id => id }), getAll,
    runTransaction: async run => run({ getAll, update: (_, patch) => writes.push(patch) }),
  };
  const flow = { generateLyricsTranslationsFlow: async () => output, model: { promptVersion: "fixture" } };
  const reviewed = { ...target, reviewedIndices: [1] };
  await complete(db, reviewed, flow, false);
  assert.equal(writes.length, 0);
  assert.equal((await complete(db, reviewed, flow, true)).filled, 1);
  assert.equal(writes.length, 1);
  assert.ok(FieldValue.delete().isEqual(writes[0].previewVersion));
  assert.deepEqual(writes[0].lyricTranslations, ["기존 문장", output[1], null, null]);
});
