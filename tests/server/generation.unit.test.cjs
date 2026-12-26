const assert = require("node:assert/strict");
const { test } = require("node:test");
const { setTimeout: delay } = require("node:timers/promises");

const built = "../../apps/functions/lib/apps/functions/src";
const parseLyrics = require(built + "/shared/utils/parseLyrics").default;
const { orderIndexedValues, validSectionBreaks } = require(built + "/shared/utils/indexedValues");
const { retryGeneration, retryOnTimeout } = require(built + "/shared/utils/retryGeneration");
const { checkpointFromStory, generateStory, previewFields } = require(built + "/domains/story/flows/generateStory/flow");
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

test("optional generation retries one local timeout within the same budget but never retries cancellation or rejection", async () => {
  let attempts = 0;
  const controller = new AbortController();
  const finish = await retryOnTimeout(async signal => {
    if (++attempts === 1) await delay(1000, undefined, { signal });
    return "ready";
  }, controller.signal, 160);
  assert.equal(finish, "ready");
  assert.equal(attempts, 2);
  await assert.rejects(retryOnTimeout(async () => {
    attempts++;
    throw new Error("unavailable");
  }, controller.signal, 160), /unavailable/);
  assert.equal(attempts, 3);
  await assert.rejects(retryOnTimeout(async signal => {
    attempts++;
    controller.abort();
    signal.throwIfAborted();
  }, controller.signal, 160), { name: "AbortError" });
  assert.equal(attempts, 4);
  await assert.rejects(retryOnTimeout(async () => { attempts++; }, controller.signal, 160));
  assert.equal(attempts, 4);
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
  assert.equal(result.generation.overview.providerRoute, "vertex-global-adc");
});

test("resuming completed prose checkpoints keeps the actual model in previews and durable metadata", async () => {
  const modelId = "gemini-3.5-flash-lite";
  const checkpoint = {
    sectionBreaks: [], lyricTranslations: ["초록"], wordNotes: [],
    overview: { value: "나무", preview: "나무", groundedFacts: [], modelId },
    sectionNotes: { value: ["나뭇잎"], preview: ["나뭇잎"], groundedFacts: [], modelId },
  };
  const result = await generateStory({
    track: { title: "green", artists: [], album: null, lyrics: { lrclib: [{ text: "Green", start: 0, end: 1 }] } },
    lyricsProvider: "lrclib", language: "ko", checkpoint, signal: new AbortController().signal,
    async saveField() { assert.fail("the job already has all stages"); },
  }, {});
  for (const stage of ["overview", "sectionNotes"]) {
    assert.equal(result.generation[stage].modelId, modelId);
    assert.deepEqual(previewFields(checkpoint).generation[stage], result.generation[stage]);
  }
  assert.equal(result.generation.lyricTranslations.modelId, "gemini-3.8-flash");
});

test("translations and overview publish independently while notes wait, then retry only notes", { timeout: 5_000 }, async () => {
  const lyrics = [
    { text: "달 아래 I keep walking", start: 0, end: 1 },
    { text: "The night is still young", start: 1, end: 2 },
    { text: "멀어지는 불빛", start: 2, end: 3 },
  ];
  const checkpoint = {};
  const translations = Promise.withResolvers();
  const overview = Promise.withResolvers();
  const notes = Promise.withResolvers();
  const notesStarted = Promise.withResolvers();
  const translationsSaved = Promise.withResolvers();
  const overviewSaved = Promise.withResolvers();
  const track = { title: "달빛 기록", artists: ["예시 가수"], album: null, lyrics: { lrclib: lyrics } };
  const translated = ["달 아래 나는 계속 걸어가", "밤은 아직 깊지 않았어", null];
  const description = { value: "달빛을 따라 걸으며 뒤돌아보는 노래.", preview: "달빛을 따라 걸으며 뒤돌아보는 노래.", groundedFacts: [] };
  const input = {
    track,
    lyricsProvider: "lrclib",
    language: "ko",
    checkpoint,
    signal: new AbortController().signal,
    async saveField(key, value) {
      checkpoint[key] = structuredClone(value);
      if (key === "lyricTranslations") translationsSaved.resolve();
      if (key === "overview") overviewSaved.resolve();
    },
  };
  const pending = generateStory(input, {
    async generateSectionBreaks() { return [0]; },
    async generateSectionNotes({ lyrics: sections }) {
      notesStarted.resolve(sections);
      return notes.promise;
    },
    async generateTranslations({ lyrics: inputLyrics }) {
      assert.deepEqual(inputLyrics, lyrics);
      return translations.promise;
    },
    async generateOverview() { return overview.promise; },
    async generateWordNotes() { return []; },
  });
  let finished = false;
  const generation = pending.then((result) => {
    finished = true;
    return { result };
  }, (error) => {
    finished = true;
    return { error };
  });

  assert.deepEqual(await notesStarted.promise, [["달 아래 I keep walking"], ["The night is still young", "멀어지는 불빛"]]);
  translations.resolve(translated);
  await translationsSaved.promise;
  assert.deepEqual(checkpoint.lyricTranslations, translated);
  assert.equal(Object.hasOwn(checkpoint, "overview"), false);
  assert.equal(Object.hasOwn(checkpoint, "sectionNotes"), false);
  const beforeOverview = previewFields(checkpoint);
  assert.equal(beforeOverview.readyFields.lyricTranslations, true);
  assert.equal(beforeOverview.readyFields.overview, undefined);
  assert.equal(beforeOverview.readyFields.sectionNotes, undefined);
  assert.equal(beforeOverview.sectionNotesStatus, "IN_PROGRESS");
  assert.equal(finished, false);

  overview.resolve(description);
  await overviewSaved.promise;
  assert.deepEqual(checkpoint.overview, description);
  assert.equal(Object.hasOwn(checkpoint, "sectionNotes"), false);
  const beforeNotes = previewFields(checkpoint);
  assert.equal(beforeNotes.readyFields.overview, true);
  assert.equal(beforeNotes.readyFields.sectionNotes, undefined);
  assert.equal(beforeNotes.overview, description.value);
  assert.equal(beforeNotes.sectionNotesStatus, "IN_PROGRESS");
  assert.equal(finished, false);

  notes.reject(new Error("section provider unavailable"));
  const { result, error } = await generation;
  assert.ifError(error);
  assert.equal(result.sectionNotesStatus, "FAILED");
  assert.equal(result.sectionNotesErrorCode, "AI_GENERATION_FAILED");
  assert.deepEqual(result.sectionNotes, [null, null]);
  assert.equal(Object.hasOwn(result.generation, "sectionNotes"), false);
  assert.deepEqual(result.lyricTranslations, translated);
  assert.equal(result.overview, description.value);
  assert.equal(Object.hasOwn(checkpoint, "sectionNotes"), false);

  const retryCheckpoint = checkpointFromStory(structuredClone(result));
  assert.equal(Object.hasOwn(retryCheckpoint, "sectionNotes"), false);
  const failedPreview = previewFields(retryCheckpoint, result.sectionNotesErrorCode, result.generation);
  assert.equal(failedPreview.sectionNotesStatus, "FAILED");
  assert.equal(failedPreview.sectionNotesErrorCode, "AI_GENERATION_FAILED");
  assert.equal(failedPreview.readyFields.lyricTranslations, true);
  assert.equal(failedPreview.readyFields.overview, true);
  assert.equal(failedPreview.readyFields.sectionNotes, undefined);
  assert.equal(failedPreview.overview, undefined);
  assert.equal(failedPreview.overviewFull, description.value);
  const writes = [];
  const recoveredNotes = ["첫 줄의 발걸음은 출발을 뜻한다.", "불빛이 멀어지면서 여운을 남긴다."];
  const unexpected = (stage) => async () => assert.fail(`Retry called completed stage: ${stage}`);
  const recovered = await generateStory({
    ...input,
    checkpoint: retryCheckpoint,
    async saveField(key) { writes.push(key); },
  }, {
    generateSectionBreaks: unexpected("sectionBreaks"),
    generateTranslations: unexpected("lyricTranslations"),
    generateOverview: unexpected("overview"),
    generateWordNotes: unexpected("wordNotes"),
    async generateSectionNotes() { return { value: recoveredNotes, preview: recoveredNotes, groundedFacts: [] }; },
  });
  assert.deepEqual(writes, ["sectionNotes"]);
  assert.equal(recovered.sectionNotesStatus, "READY");
  assert.equal(recovered.sectionNotesErrorCode, undefined);
  assert.deepEqual(recovered.sectionNotes, recoveredNotes);
  assert.deepEqual(recovered.lyricTranslations, translated);
  assert.equal(recovered.overview, description.value);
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
    { provider: "googleai" },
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

test("facts-only preview uses the cited fields while legacy preview keeps only lyric interpretation", () => {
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
  const progress = previewFields(checkpoint);
  assert.equal(progress.overview, undefined);
  assert.equal(progress.overviewFull, publicationFact);
  assert.deepEqual(progress.generation.overview.groundedFacts, groundedFacts);
  assert.deepEqual(progress.sectionNotes, ["화자가 떠나는 순간이다.", null]);
  assert.deepEqual(progress.sectionNotesFull, checkpoint.sectionNotes.value);
  assert.deepEqual(progress.generation.sectionNotes.groundedFacts, groundedFacts);
  assert.deepEqual(progress.lyricTranslations, ["떠나는 순간."]);
  assert.deepEqual(progress.readyFields, { overview: true, lyricTranslations: true, sectionNotes: true });
  assert.equal(progress.sectionNotesStatus, "READY");
});

test("mixed overview preserves the legacy lyric preview and sends the extra fact with sources", () => {
  const interpretation = "멀어지는 불빛을 보며 남겨진 마음을 노래한다.";
  const claim = "이 곡은 5월 1일에 공개됐다.";
  const groundedFacts = [{ claim, sources: [{ url: "https://example.org/catalog" }] }];
  const progress = previewFields({
    overview: { preview: interpretation, value: interpretation + "\n\n" + claim, groundedFacts },
  });

  assert.equal(progress.overview, interpretation);
  assert.equal(progress.overviewFull, interpretation + "\n\n" + claim);
  assert.deepEqual(progress.generation.overview.groundedFacts, groundedFacts);
  assert.equal(progress.readyFields.overview, true);
  assert.equal(progress.sectionNotesStatus, "IN_PROGRESS");
});

test("a glossary failure keeps a usable translation but never hides a failed checkpoint or cancellation", async () => {
  const track = { title: "A", artists: ["B"], album: null, lyrics: { lrclib: [{ start: 0, end: 2, text: "test" }] } };
  const checkpoint = { sectionBreaks: [], lyricTranslations: ["예시"], overview: { value: "개요", preview: "개요", groundedFacts: [] },
    sectionNotes: { value: [null], preview: [null], groundedFacts: [] } };
  const controller = new AbortController();
  const input = { track, lyricsProvider: "lrclib", language: "ko", checkpoint, signal: controller.signal,
    async saveField() { throw new Error("could not save"); } };
  const result = await generateStory(input, { async generateWordNotes() { throw new Error("unavailable"); } });
  assert.equal(result.generation.wordNotes.skipped, true);
  assert.deepEqual(result.wordNotes, []);
  assert.deepEqual(result.lyricTranslations, ["예시"]);
  assert.equal(checkpoint.wordNotes, undefined);
  await assert.rejects(generateStory(input, { async generateWordNotes() { return []; } }), /could not save/);
  await assert.rejects(generateStory(input, { async generateWordNotes() { controller.abort(); throw new Error("stop"); } }), /stop/);
});
