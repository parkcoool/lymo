const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const { test } = require("node:test");

process.env.FUNCTIONS_EMULATOR = "true";
delete process.env.ENABLE_FIREBASE_MONITORING;

const built = "../../apps/functions/lib/apps/functions/src";
const configPath = require.resolve(built + "/config");
const { genkit } = createRequire(configPath)("genkit");
const ai = genkit({});
require.cache[configPath] = { id: configPath, filename: configPath, loaded: true, exports: { ai } };
const { generateLyricsTranslationsFlow, OmittedTranslationsError } =
  require(built + "/domains/lyric/flows/generateLyricTranslations/flow");
const { generateWordNotesFlow } = require(built + "/domains/lyric/flows/generateWordNotes/flow");

const { generateSectionBreaksFlow } = require(built + "/domains/story/flows/generateSectionBreaks/flow");
const { generateSectionNotesFlow } = require(built + "/domains/story/flows/generateSectionNotes/flow");
const { generateTrackInsightFlow } = require(built + "/domains/track/flows/generateTrackInsight/flow");
const { generateTrackOverviewFlow } = require(built + "/domains/track/flows/generateTrackOverview/flow");

const modelReplies = [];
const requests = [];

const model = ai.defineModel({
  name: "test-model-output",
  info: { supports: { constrained: "all", output: ["text"] } },
}, async (request) => {
  assert.ok(modelReplies.length > 0, "All model calls must have a local fixture");
  const provided = modelReplies.shift();
  const reply = typeof provided === "string" ? { text: provided } : provided;
  return {
    finishReason: "stop",
    message: { role: "model", content: [{ text: reply.text }] },
    ...(reply.custom ? { custom: reply.custom } : {}),
  };
});
const generate = ai.generate.bind(ai);
ai.generate = (options) => {
  requests.push(options);
  return generate({ ...options, model });
};

const translationInput = {
  lyrics: [
    { start: 0, end: 1, text: "오늘 / this still feels new." },
    { start: 1, end: 2, text: "Second line." },
    { start: 2, end: 3, text: "처음 같은 오늘" },
  ],
  config: { language: "ko" },
};
const wordNotesInput = {
  trackInfo: { title: "Test Track", artists: ["Test Artist"], album: null },
  lyrics: ["A lyric with a backstory."],
  config: { language: "ko" },
};

test("translation retries malformed output and keeps mixed-language lines at their original indices", async () => {
  const before = structuredClone(translationInput);
  modelReplies.push("malformed", JSON.stringify([
    { index: 2, text: null },
    { index: 1, text: "두 번째 줄" },
    { index: 0, text: "오늘도 아직 새롭게 느껴져" },
  ]));
  const result = await generateLyricsTranslationsFlow(translationInput);
  assert.deepEqual(result, ["오늘도 아직 새롭게 느껴져", "두 번째 줄", null]);
  assert.deepEqual(translationInput, before);
  assert.equal(modelReplies.length, 0);

  const request = requests.at(-1);
  assert.equal(request.model, "vertexai/gemini-3.8-flash");
  assert.equal(request.output.jsonSchema.maxItems, 3);
  assert.deepEqual(JSON.parse(request.prompt).lyrics, before.lyrics.map(({ text }, index) => ({ index, text })));
});

test("a vocal refrain is allowed to have no translation but a foreign passage is retried", async () => {
  for (const [language, text] of [["ko", "Ooh ooh ooh ooh"], ["en", "우우우 우우 우우 워어"],
    ["en", "랄랄라 랄랄라 랄랄라"], ["ko", "Lalala lalala lalala lalala"]]) {
    modelReplies.push(JSON.stringify([{ index: 0, text: null }]));
    const input = { config: { language }, lyrics: [{ start: 0, end: 2, text }] };
    assert.deepEqual(await generateLyricsTranslationsFlow(input), [null]);
  }
  modelReplies.push(JSON.stringify([{ index: 0, text: null }]),
    JSON.stringify([{ index: 0, text: "비가 그치고 함께 걸었어" }]));
  assert.deepEqual(await generateLyricsTranslationsFlow({
    lyrics: [{ start: 0, end: 2, text: "When rain stopped we walked together" }], config: { language: "ko" },
  }), ["비가 그치고 함께 걸었어"]);
  assert.equal(modelReplies.length, 0);
});

test("a missing verse in a different script is retried without losing its translated neighbors", async () => {
  for (const [language, text, corrected] of [
    ["ko", "هنا تبدأ الرحلة إلى المدينة", "여기서 도시로 가는 여행이 시작돼"],
    ["ko", "Chiếc thuyền đã rời bến", "배가 부두를 떠났어"],
    ["en", "Завтра откроют мост", "The bridge opens tomorrow"],
  ]) {
    const prior = language === "ko" ? "지도를 챙겼어" : "I packed the map";
    const lyrics = [language === "ko" ? "I packed the map" : "지도를 챙겼어", text]
      .map((text, index) => ({ start: index, end: index + 1, text }));
    modelReplies.push(JSON.stringify([{ index: 0, text: prior }, { index: 1, text: null }]),
      JSON.stringify([{ index: 1, text: corrected }, { index: 0, text: "ignored" }]));
    assert.deepEqual(await generateLyricsTranslationsFlow({ lyrics, config: { language } }), [prior, corrected]);
    assert.equal(modelReplies.length, 0);
  }
  for (const text of ["آه آه آه آه آه", "٠١٢٣٤٥٦٧٨٩", "말없이 가만히 기다려", "ララララララララ",
    "Шу-би-ду-ба, шу-би-ду-ба", "О, шу-би-ду-ба, о шу-би-ду-ба"]) {
    modelReplies.push(JSON.stringify([{ index: 0, text: null }]));
    const input = { lyrics: [{ start: 0, end: 2, text }], config: { language: "ko" } };
    assert.deepEqual(await generateLyricsTranslationsFlow(input), [null]);
    assert.equal(modelReplies.length, 0);
  }
});

test("translation retries omitted Japanese and Chinese lines without translating a repeated vocal", async () => {
  const line = text => ({ start: 0, end: 3, text });
  for (const [text, value, language] of [
    ["夜が明ける前に着いた", "날이 밝기 전에 도착했어", "ko"],
    ["我在门口等了一整夜", "I waited at the door all night", "en"],
    ["もっともっともっと遠くへ行こう", "더 더 더 멀리 가자", "ko"],
    ["パパパンがたべたい", "아빠, 빵이 먹고 싶어", "ko"],
    ["かわいいいぬだね", "귀여운 강아지네", "ko"],
    ["なれなれなれしあわせになれ", "행복해져라", "ko"],
    ["なれなれなれ しあわせになれ", "행복해져라", "ko"],
    ["しあわせになれなれなれ", "행복해져라", "ko"],
    ["パラパラパラとふってきた", "후드득 비가 내렸어", "ko"],
    ["どこにもいかないいい", "아무 데도 안 갈 거야", "ko"],
    ["どこにもいかないー", "아무 데도 안 갈 거야", "ko"],
    ["どこにもいかない", "아무 데도 안 갈 거야", "ko"],
    ["一緒に映画を見に行かない？", "같이 영화 보러 갈래?", "ko"],
    ["どこにもいかないいいー", "아무 데도 안 갈 거야", "ko"],
    ["このまちからいかないい！", "여기서 떠나지 않아!", "ko"],
    ["あなたも出ていかないで", "너도 떠나지 마", "ko"],
    ["きみのえがおがいいい", "네 미소가 좋아", "ko"],
    ["ルラルラルラあなたにあえてよかった", "널 만나서 다행이야", "ko"],
    ["あなたにあえてよかった", "널 만나서 다행이야", "ko"],
    ["ララララ あなたにあえてよかった", "라라라라 널 만나서 다행이야", "ko"],
    ["カーテンノムコウガワ", "커튼 너머", "ko"],
    ["夜が明ける前に着いた (Oh)", "날이 밝기 전에 도착했어", "ko"],
    ["我在门口等了一整夜 (Oh)", "I waited at the door all night", "en"],
  ]) {
    modelReplies.push(JSON.stringify([{ index: 0, text: null }]), JSON.stringify([{ index: 0, text: value }]));
    assert.deepEqual(await generateLyricsTranslationsFlow({ lyrics: [line(text)], config: { language } }), [value]);
    assert.equal(requests.at(-1).system.includes("Xのうちに"), language === "ko");
    assert.equal(requests.at(-1).system.includes("Preserve sentence mood"),
      ["どこにもいかないいい", "どこにもいかないー", "どこにもいかないいいー", "このまちからいかないい！"].includes(text));
    if (text === "どこにもいかないー") assert.match(requests.at(-1).system, /Keep questions and invitations/);
    assert.equal(modelReplies.length, 0);
  }
  const pair = ["どこにもいかないー", "一緒に映画を見に行かない？"];
  const rendered = ["아무 데도 안 가", "같이 영화 보러 갈래?"];
  modelReplies.push(JSON.stringify(rendered.map((text, index) => ({ index, text }))));
  assert.deepEqual(await generateLyricsTranslationsFlow({
    lyrics: pair.map(line), config: { language: "ko" },
  }), rendered);
  assert.match(requests.at(-1).system, /In declarative lines only/);
  assert.match(requests.at(-1).system, /Keep questions and invitations/);
  for (const text of [
    "ルラルラルラシュビドゥバ", "シュビドゥバルラルラルラ", "るらるらるらしゅびどぅば", "ルラルラルラーシュビドゥバ",
    "シュビドゥバ シュビドゥバ パパパ", "パパパ シュビドゥバシュビドゥバ", "シュビドゥバラ ラララ", "パパパパシュビドゥバラララ",
    "ルラルラルラシュビドゥバラララ", "ラパラパラパシュビドゥバ", "ナラナラナラしゅびどぅば", "シュビドゥバパラパラパラ",
    "シュビドゥバ ララ", "シュビドゥバ (アー アー)", "シュビドゥバ ララララパラパラパ", "シュビドゥバ ラララ ラパラパラパ",
    "ルラルラルラ シュビドゥビ", "しゅびどぅび るらるらるら", "ルラルラルラシャバドゥビ", "シャバドゥビ ルラルラルラ",
    "ララララ ララララ", "シュビドゥバ シュビドゥバ", "シュビドゥバシュビドゥバ (Oh)", "しゅびどぅば しゅびどぅば",
    "シュビドゥバ パパパパ", "しゅびどぅば ぱぱぱぱ", "シュビドゥバ パパパパー", "シュビドゥバパパパパ", "しゅびどぅば ぴぴぴぴー",
    "パパパパシュビドゥバ", "ららららしゅびどぅば", "シュビドゥバ ララララ", "しゅびどぅば らららら", "シュビドゥバ ルラルラルラ", "ｼｭﾋﾞﾄﾞｩﾊﾞ ﾗﾗﾗﾗ",
  ]) {
    modelReplies.push(JSON.stringify([{ index: 0, text: null }]));
    assert.deepEqual(await generateLyricsTranslationsFlow({
      lyrics: [line(text)], config: { language: "ko" },
    }), [null]);
  }
});

test("Genkit story streaming publishes the same validated word notes as its final output", async () => {
  const notes = [{ lyricIndex: 0, word: "backstory", note: "곡의 배경 이야기" }];
  modelReplies.push(JSON.stringify(notes));
  const { stream, output } = generateWordNotesFlow.stream(wordNotesInput);
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);

  assert.deepEqual(chunks, [notes]);
  assert.deepEqual(await output, notes);
  assert.equal(requests.at(-1).model, "vertexai/gemini-3.8-flash");
  assert.equal(modelReplies.length, 0);
});

test("Genkit rejects oversized word notes without returning a final result", async () => {
  modelReplies.push(JSON.stringify([
    { lyricIndex: 0, word: "backstory", note: "가".repeat(64_001) },
  ]));
  await assert.rejects(generateWordNotesFlow(wordNotesInput));
  assert.equal(modelReplies.length, 0);
});

function citeJson(value, claim, { suggestions = false } = {}) {
  const text = JSON.stringify(value);
  const claimStart = text.indexOf(claim);
  const startIndex = Buffer.byteLength(text.slice(0, claimStart));
  return {
    text,
    custom: {
      steps: [
        ...(suggestions ? [{ type: "google_search_result", result: [{ search_suggestions: "provider UI" }] }] : []),
        {
          type: "model_output",
          content: [{
            type: "text",
            text,
            annotations: [{
              type: "url_citation",
              start_index: startIndex,
              end_index: startIndex + Buffer.byteLength(claim),
              url: "https://example.org/liner-notes",
              title: "Liner notes",
            }],
          }],
        },
      ],
    },
  };
}

test("section boundaries use the Flash-Lite model with a native bounded schema", async () => {
  modelReplies.push("[1,3]");
  const lyrics = Array.from({ length: 5 }, (_, index) => ({
    start: index,
    end: index + 1,
    text: "테스트 가사",
  }));
  assert.deepEqual(await generateSectionBreaksFlow({ lyrics }), [1, 3]);
  const request = requests.at(-1);
  assert.equal(request.model, "vertexai/gemini-3.5-flash-lite");
  assert.equal(request.output.jsonSchema.items.maximum, 3);
  assert.equal(Object.hasOwn(request.config, "temperature"), false);
});

test("overview adds only the fact tied to an actual provider citation", async () => {
  const interpretation = "한 사람을 기다리는 마음을 노래한다.";
  const claim = "이 녹음은 2018년에 발매됐다.";
  modelReplies.push(citeJson({ interpretation, facts: [claim, "확인되지 않은 주장."] }, claim));
  const { stream, output } = generateTrackOverviewFlow.stream(wordNotesInput);
  const preview = [];
  for await (const chunk of stream) preview.push(chunk);
  const result = await output;

  assert.deepEqual(preview, [interpretation]);
  assert.equal(result.preview, interpretation);

  assert.equal(result.value, interpretation + "\n\n" + claim);
  assert.equal(result.groundedFacts[0].claim, claim);
  const request = requests.at(-1);
  assert.equal(request.model, "vertexai/gemini-3.8-flash");
  assert.deepEqual(request.config.googleSearchRetrieval, {});
  assert.equal(request.output.jsonSchema.properties.facts.maxItems, 3);
});

test("a failed prose request switches to a fast ungrounded retry with explicit provenance", async () => {
  const draft = { interpretation: "비가 그친 거리를 보며 기다려요.", facts: [] };
  const { previewFields } = require(built + "/domains/story/flows/generateStory/flow");
  modelReplies.push("malformed", JSON.stringify(draft), "malformed", JSON.stringify([{ ...draft, index: 0 }]));
  const overview = await generateTrackOverviewFlow(wordNotesInput);
  const sectionNotes = await generateSectionNotesFlow({ ...wordNotesInput, lyrics: [wordNotesInput.lyrics] });
  assert.deepEqual(sectionNotes.value, [draft.interpretation]);
  assert.equal(overview.value, draft.interpretation);
  assert.equal(modelReplies.length, 0);
  const progress = previewFields({ overview, sectionNotes });
  for (const [offset, key] of [[-3, "overview"], [-1, "sectionNotes"]]) {
    const retry = requests.at(offset);
    assert.equal(requests.at(offset - 1).model, "vertexai/gemini-3.8-flash");
    assert.equal(retry.model, "vertexai/gemini-3.5-flash-lite");
    assert.equal(retry.config.googleSearchRetrieval, undefined);
    assert.equal(retry.output.format, "json");
    if (key === "overview") assert.equal(retry.output.jsonSchema.properties.interpretation.type, "string");
    else assert.equal(retry.output.jsonSchema.minItems, 1);
    assert.equal(retry.config.thinkingConfig.thinkingLevel, "MINIMAL");
    assert.equal(progress.generation[key].modelId, "gemini-3.5-flash-lite");
  }
});

test("facts-only overview retains its source in final output and emits no uncited preview", async () => {
  const claim = "이 녹음은 2018년에 발매됐다.";
  modelReplies.push(citeJson({ interpretation: null, facts: [claim] }, claim));
  const { stream, output } = generateTrackOverviewFlow.stream(wordNotesInput);
  const preview = [];
  for await (const chunk of stream) preview.push(chunk);

  assert.deepEqual(preview, []);
  assert.deepEqual(await output, {
    value: claim,
    preview: null,
    groundedFacts: [{ claim, sources: [{ url: "https://example.org/liner-notes", title: "Liner notes" }] }],
  });
});

test("section results keep their indices and hide facts when provider suggestions cannot be shown", async () => {
  const claim = "이 부분에는 초판 녹음이 쓰였다.";
  const rows = [
    { index: 1, interpretation: "반복되는 문장이 긴장감을 키운다.", facts: [claim] },
    { index: 0, interpretation: null, facts: [] },
  ];
  const input = { ...wordNotesInput, lyrics: [["첫 부분"], ["둘째 부분"]] };
  modelReplies.push(citeJson(rows, claim));
  const result = await generateSectionNotesFlow(input);
  assert.equal(result.value[0], null);
  assert.equal(result.groundedFacts[0].sectionIndex, 1);
  assert.ok(result.value[1].includes(claim));
  assert.deepEqual(result.preview, [null, rows[0].interpretation]);
  assert.equal(requests.at(-1).model, "vertexai/gemini-3.8-flash");

  modelReplies.push(citeJson(rows, claim, { suggestions: true }));
  const withoutSuggestionsUi = await generateSectionNotesFlow(input);
  assert.deepEqual(withoutSuggestionsUi.value, [null, rows[0].interpretation]);
  assert.deepEqual(withoutSuggestionsUi.groundedFacts, []);
});

test("notification requires exact grounding and falls back to independently validated lyrics", async () => {
  const claim = "이 곡의 보컬은 한 번에 녹음됐다.";
  const external = { message: claim, scores: { trivia: 100, depth: 70, impact: 90 } };
  const lyric = {
    message: "숨겨진 이야기가 가사에 여운을 남겨요.",
    lyricQuote: "backstory",
    scores: { trivia: 55, depth: 80, impact: 85 },
  };
  const draft = { external, lyric };
  const input = { ...wordNotesInput, lyrics: wordNotesInput.lyrics.join(" ") };

  modelReplies.push(citeJson(draft, claim));
  assert.equal((await generateTrackInsightFlow(input)).message, lyric.message);
  assert.equal(requests.at(-1).config.googleSearchRetrieval, undefined);

  input.config = { ...input.config, supportsSources: true };
  modelReplies.push(JSON.stringify(draft));
  assert.equal((await generateTrackInsightFlow(input)).message, lyric.message);

  modelReplies.push(citeJson(draft, claim, { suggestions: true }));
  const fallback = await generateTrackInsightFlow(input);
  assert.equal(fallback.message, lyric.message);
  assert.deepEqual(fallback.scores, lyric.scores);
  assert.equal(fallback.generation.groundedFacts, undefined);

  modelReplies.push(citeJson({ external, lyric: { ...lyric, lyricQuote: "absent phrase" } }, claim, {
    suggestions: true,
  }));
  assert.equal((await generateTrackInsightFlow(input)).message, null);

  modelReplies.push(citeJson(draft, claim));
  const result = await generateTrackInsightFlow(input);
  assert.equal(result.message, claim);
  assert.equal(result.generation.groundedFacts[0].claim, claim);
  assert.equal(result.generation.modelId, "gemini-3.5-flash-lite");
  assert.equal(result.generation.provider, "vertexai");
  assert.equal(result.generation.providerRoute, "vertex-global-adc");
  assert.equal(requests.at(-1).model, "vertexai/gemini-3.5-flash-lite");
});

test("a missing translation for a fully foreign phrase is retried, not silently shown blank", async () => {
  const lyrics = [{ start: 0, end: 2, text: "the station clock was slow" }];
  modelReplies.push('[{"index":0,"text":null}]', '[{"index":0,"text":"역 시계는 느렸어"}]');
  assert.deepEqual(await generateLyricsTranslationsFlow({ ...translationInput, lyrics }), ["역 시계는 느렸어"]);
  assert.equal(modelReplies.length, 0);
  assert.equal(requests.at(-1).config.thinkingConfig.thinkingLevel, "LOW");
});

test("only two validated omissions identify a missing translation to the maintenance tool", async () => {
  const lyrics = [{ start: 0, end: 2, text: "the station clock was slow" }];
  const empty = '[{"index":0,"text":null}]';
  for (const [first, second, omitted] of [[empty, empty, true], [empty, "invalid", false], ["invalid", empty, false]]) {
    modelReplies.push(first, second);
    await assert.rejects(generateLyricsTranslationsFlow({ ...translationInput, lyrics }), error => {
      assert.equal(error.code, "AI_GENERATION_FAILED");
      assert.equal(error instanceof OmittedTranslationsError, omitted);
      return true;
    });
    assert.equal(modelReplies.length, 0);
  }
});

test("a missing sentence inside an otherwise translated song gets one bounded repair pass", async () => {
  const input = {
    config: { language: "ko" },
    lyrics: ["First morning", "the station clock was slow", "우우우", "Ooh ooh ooh"].map((text, i) =>
      ({ text, start: i, end: i + 1 })),
  };
  const reply = lines => JSON.stringify(lines.map((text, index) => ({ index, text })).reverse());
  const first = ["첫 아침", null, null, null];
  const second = ["다른 문장", "역 시계가 느렸어", null, null];
  const count = requests.length;
  modelReplies.push(reply(first), reply(second));
  assert.deepEqual(await generateLyricsTranslationsFlow(input), ["첫 아침", second[1], null, null]);
  assert.equal(requests.length - count, 2);
  for (const failure of ["malformed", reply([null, null, null, null])]) {
    modelReplies.push(reply(first), failure);
    assert.deepEqual(await generateLyricsTranslationsFlow(input), first);
    assert.equal(modelReplies.length, 0);
  }
  modelReplies.push(reply(second));
  assert.deepEqual(await generateLyricsTranslationsFlow(input), second);
  assert.equal(requests.length - count, 7);
});

test("vocabulary notes are compact and keep one useful explanation per phrase and line", async () => {
  const note = { lyricIndex: 0, word: "station", note: "역" };
  modelReplies.push(JSON.stringify([note, { ...note, word: "clock" }, { ...note, lyricIndex: 1 }]));
  assert.deepEqual(await generateWordNotesFlow({ ...wordNotesInput, lyrics: ["station clock", "station clock"] }), [note]);
});

test("an overview retry drops search and section analysis does not trigger a second search", async () => {
  modelReplies.push("{}", '{"interpretation":"접힌 표가 주머니 속에 남아요.","facts":[]}');
  const result = await generateTrackOverviewFlow(wordNotesInput);
  assert.ok(result.value);
  assert.deepEqual(requests.at(-2).config.googleSearchRetrieval, {});
  assert.equal(requests.at(-1).config.googleSearchRetrieval, undefined);
  modelReplies.push('[{"index":0,"interpretation":"해가 저물어요.","facts":[]}]');
  await generateSectionNotesFlow({ ...wordNotesInput, lyrics: [["test"]] });
  assert.equal(requests.at(-1).config.googleSearchRetrieval, undefined);
});
