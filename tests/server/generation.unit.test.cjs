const assert = require("node:assert/strict");
const { test } = require("node:test");
const { setTimeout: delay } = require("node:timers/promises");

const built = "../../apps/functions/lib/apps/functions/src";
const parseLyrics = require(built + "/shared/utils/parseLyrics").default;
const { orderIndexedValues, validSectionBreaks } = require(built + "/shared/utils/indexedValues");
const { retryGeneration } = require(built + "/shared/utils/retryGeneration");
const { generateStory, previewFields } = require(built + "/domains/story/flows/generateStory/flow");
const { aiModels } = require(built + "/config/aiModels");
const {
  canCacheInsight, insightScoreKey, readInsightScores,
} = require(built + "/domains/notification/flows/retrieveTrackNoti/scoreCache");
const { isBoundedCallableData } = require(built + "/shared/http/inputLimits");
const { readJsonResponse } = require(built + "/shared/http/readJsonResponse");
const { parseModelArray } = require(built + "/shared/utils/modelOutput");

test("callable input accepts short scalar fields and rejects collections before schema validation", () => {
  assert.equal(isBoundedCallableData({ title: "제목", durationInSeconds: 15, retry: true }), true);
  assert.equal(isBoundedCallableData({ title: "x".repeat(301) }), false);
  assert.equal(isBoundedCallableData({ title: ["제목"] }), false);
  assert.equal(isBoundedCallableData({ title: { text: "제목" } }), false);
  assert.equal(isBoundedCallableData(Object.fromEntries(
    Array.from({ length: 9 }, (_, index) => [`field${index}`, "값"])
  )), false);
});

test("overlarge model responses never reach the array schema", () => {
  let parsed = 0;
  const shape = { safeParse(data) { parsed++; return { success: true, data }; } };
  assert.equal(parseModelArray(JSON.stringify(["a", "b"]), 1, shape), null);
  assert.equal(parseModelArray(JSON.stringify(["가".repeat(64_001)]), 1, shape), null);
  assert.equal(parsed, 0);
  assert.equal(parseModelArray("[unquoted]", 1, shape), null);
  assert.deepEqual(parseModelArray('["가"]', 1, shape), ["가"]);
  assert.equal(parsed, 1);
});

test("provider response body is bounded before JSON decoding", async () => {
  assert.deepEqual(await readJsonResponse(new Response('{"title":"곡"}'), 64), { title: "곡" });
  await assert.rejects(readJsonResponse(new Response("x".repeat(65)), 64), /size limit/);
});

test("LRC accepts whole and millisecond times, repeats and instrumental gaps", () => {
  assert.deepEqual(
    parseLyrics("[ti:A title]\n[00:08.125]back\n[00:01][00:10.50]line\n[00:02]\n[00:30.100]out of bounds", 20),
    [
      { text: "line", start: 1, end: 2 },
      { text: "back", start: 8.125, end: 10.5 },
      { text: "line", start: 10.5, end: 20 },
    ]
  );
});

test("ordered translations reject duplicate, missing and invalid line numbers", () => {
  assert.deepEqual(orderIndexedValues([{ index: 1, text: "둘" }, { index: 0, text: null }], 2), [null, "둘"]);
  assert.equal(orderIndexedValues([{ index: 0, text: "둘" }, { index: 0, text: "하나" }], 2), null);
  assert.equal(orderIndexedValues([{ index: 2, text: "둘" }], 1), null);
  assert.equal(orderIndexedValues([{ index: 0.5, text: "둘" }], 1), null);
  assert.equal(orderIndexedValues([], 1), null);
});

test("section boundaries must be strictly ascending integers before the final line", () => {
  assert.ok(validSectionBreaks([0, 2], 5));
  assert.ok(validSectionBreaks([], 1));
  for (const indices of [[2, 1], [1, 1], [0.5], [4], [-1], []]) {
    assert.equal(validSectionBreaks(indices, 5), false);
  }
});

test("AI retries an invalid result and a timed-out attempt before returning a complete result", async () => {
  const attempts = [];
  const failures = [];
  const result = await retryGeneration(async (signal, attempt) => {
    attempts.push(attempt);
    if (attempt === 0) return null;
    if (attempt === 1) await delay(200, undefined, { signal });
    return ["번역"];
  }, {
    signal: new AbortController().signal,
    attemptTimeoutMs: 20,
    onFailure(error) { failures.push(error.name); },
  });
  assert.deepEqual(attempts, [0, 1, 2]);
  assert.deepEqual(failures, ["AbortError"]);
  assert.deepEqual(result, ["번역"]);
});

test("exhausted or cancelled generation returns a failure and avoids extra AI calls", async () => {
  const signal = new AbortController();
  let calls = 0;
  await assert.rejects(retryGeneration(async () => {
    calls++;
    throw new Error("provider unavailable");
  }, { signal: signal.signal }), { code: "AI_GENERATION_FAILED" });
  assert.equal(calls, 3);

  signal.abort();
  await assert.rejects(retryGeneration(async () => {
    calls++;
    return "";
  }, { signal: signal.signal }), { code: "AI_GENERATION_FAILED" });
  assert.equal(calls, 3);
});

test("retry resumes the missing AI stage and preserves completed checkpoints", async () => {
  const checkpoint = {};
  const calls = [];
  const track = {
    title: "Test track",
    artists: ["Test artist"],
    album: null,
    lyrics: { lrclib: [
      { text: "first", start: 0, end: 1 },
      { text: "second", start: 1, end: 2 },
    ] },
  };
  const input = {
    track,
    lyricsProvider: "lrclib",
    language: "ko",
    checkpoint,
    signal: new AbortController().signal,
    async saveField(key, value) { checkpoint[key] = value; },
  };
  const generators = {
    async generateSectionBreaks() { calls.push("breaks"); return []; },
    async generateSectionNotes() { calls.push("notes"); return { value: [null], preview: [null], groundedFacts: [] }; },
    async generateOverview() { calls.push("overview"); return { value: "곡 개요", preview: "곡 개요", groundedFacts: [] }; },
    async generateWordNotes() { calls.push("words"); return []; },
    async generateTranslations() {
      calls.push("translations");
      throw new Error("provider unavailable");
    },
  };
  await assert.rejects(generateStory(input, generators), /provider unavailable/);
  assert.equal(Object.hasOwn(checkpoint, "lyricTranslations"), false);
  assert.deepEqual(checkpoint, {
    sectionBreaks: [],
    sectionNotes: { value: [null], preview: [null], groundedFacts: [] },
    wordNotes: [],
    overview: { value: "곡 개요", preview: "곡 개요", groundedFacts: [] },
  });

  const beforeRetry = calls.length;
  generators.generateTranslations = async () => {
    calls.push("translations");
    return ["첫 줄", "다음 줄"];
  };
  const result = await generateStory(input, generators);
  assert.deepEqual(calls.slice(beforeRetry), ["translations"]);
  assert.deepEqual(result.lyricTranslations, ["첫 줄", "다음 줄"]);
  assert.equal(result.overview, "곡 개요");
  assert.equal(result.generation.overview.modelId, "gemini-3.8-flash");
  assert.equal(result.generation.overview.provider, "vertexai");
});

test("notification scores are isolated by source capability, language, and generation version", () => {
  const scores = { trivia: 5, depth: 10, impact: 15 };
  const lyricsScope = insightScoreKey("ko", false);
  const sourcesScope = insightScoreKey("ko", true);
  const track = {
    scores,
    insightScores: {
      [lyricsScope]: { scores, generation: aiModels.notification },
    },
  };

  assert.deepEqual(readInsightScores(track, lyricsScope), scores);
  assert.equal(readInsightScores(track, sourcesScope), null);
  assert.equal(readInsightScores(track, insightScoreKey("en", false)), null);
  assert.equal(readInsightScores({ scores }, lyricsScope), null);

  for (const changed of [
    { provider: "vertexai" },
    { modelId: "previous-model" },
    { promptVersion: "previous-prompt" },
  ]) {
    const stale = {
      insightScores: {
        [lyricsScope]: { scores, generation: { ...aiModels.notification, ...changed } },
      },
    };
    assert.equal(readInsightScores(stale, lyricsScope), null);
  }

  assert.equal(canCacheInsight(false, aiModels.notification), true);
  assert.equal(canCacheInsight(true, aiModels.notification), false);
  assert.equal(canCacheInsight(true, {
    ...aiModels.notification,
    groundedFacts: [{ claim: "이전 녹음본과 다르다.", sources: [{ url: "https://example.org" }] }],
  }), true);
});

test("RTDB preview projects only lyric interpretation, including restored checkpoints", () => {
  const publicationFact = "공개된 날짜는 5월 1일이다.";
  const groundedFacts = [{ claim: publicationFact, sources: [{ url: "https://example.org" }] }];
  const checkpoint = {
    overview: { value: publicationFact, preview: null, groundedFacts },
    sectionNotes: {
      value: ["화자가 떠나는 순간이다.\n\n" + publicationFact, publicationFact],
      preview: ["화자가 떠나는 순간이다.", null],
      groundedFacts,
    },
    lyricTranslations: ["떠나는 순간."],
  };
  assert.deepEqual(previewFields(checkpoint), {
    sectionNotes: ["화자가 떠나는 순간이다.", null],
    lyricTranslations: ["떠나는 순간."],
  });
  assert.equal(checkpoint.overview.value, publicationFact);
});
