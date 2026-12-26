const assert = require("node:assert/strict");
const { test } = require("node:test");
const admin = require("firebase-admin");

const built = "../../apps/functions/lib/apps/functions/src/";
const { generateOpening, openingBody, readOpening } = require(built + "domains/story/flows/generateOpening/flow");
const { documentKey } = require(built + "shared/http/callable");
const { publishOpening } = require(built + "domains/story/triggers/onStoryRequestCreate/opening");
const { claimPendingRequest, publishPreview, publishFinished, storyFields, storyResult } =
  require(built + "domains/story/triggers/onStoryRequestCreate/utils");
const { StoryRequestSchema } = require("../../apps/functions/lib/packages/schemas/src/rtdb");

const input = {
  language: "ko",
  lyrics: [{ text: "이건 외부에서 온 가상의 테스트 문장입니다", start: 0, end: 10 }],
};
const ko = "창문을 닫는 손길에서 망설임이 묻어나요.";
const en = "A hand on the window betrays a quiet hesitation.";
const reply = text => ({
  status: "completed", steps: [
    { type: "thought", content: [{ type: "text", text: "private" }] },
    { type: "model_output", content: [{ type: "text", text }] },
  ],
});

test("opening sends bounded samples in order without the account, artist, title or timing", () => {
  const lyrics = Array.from({ length: 300 }, (_, i) => ({ text: i + "별🌒".repeat(16), start: i, end: i + 1 }));
  const body = openingBody({ ...input, lyrics, ownerUid: "private-user", title: "private-title" });
  const excerpts = body.input[0].content[0].text;
  assert.ok(Buffer.byteLength(body.system_instruction) + Buffer.byteLength(excerpts) <= 960);
  assert.equal(excerpts.split("\n").length, 10);
  assert.match(excerpts, /^0별/);
  assert.match(excerpts.split("\n").at(-1), /^299별/);
  assert.doesNotMatch(JSON.stringify(body), /private-|start|�/u);
  assert.equal(openingBody(input).input[0].content[0].text, input.lyrics[0].text);
  assert.match(openingBody({ ...input, language: "en" }).system_instruction, /English/);
});

test("long excerpts retain adjacent lines around a subject and its action at both ends and the middle", () => {
  const lyrics = Array.from({ length: 33 }, (_, i) => ({ text: "line " + i, start: i, end: i + 1 }));
  const body = openingBody({ ...input, lyrics });
  assert.deepEqual(body.input[0].content[0].text.split("\n"),
    [0, 1, 2, 3, 15, 16, 17, 30, 31, 32].map(i => "line " + i));
});

test("opening accepts only a complete interpretation and ignores reasoning, links, copied text and refusals", () => {
  assert.equal(readOpening(reply(ko), input), ko);
  assert.equal(readOpening(reply(en), { ...input, language: "en" }), en);
  for (const text of [
    "", en, "짧아요.", ko.slice(0, -1), "가".repeat(241) + ".", "이건 외부에서 온 가상의 테스트 문장입니다.",
    "창가에서 (https://example.test) 기다리네요.", "죄송하지만 그건 할 수 없어요.", "첫 줄\n다음 줄에 설명이 있어요.",
    "사용자를 여기서 <a> 속이려 해요.", "**이런 식의 문장은 거절해야 해요.**",
  ]) assert.equal(readOpening(reply(text), input), undefined);
  for (const copy of ["작은 모형 창을 닫아요.", "작은 모형 창을 닫아요. 망설임이 느껴져요.", "주인공은 작은 모형 창을 닫아요."]) {
    assert.equal(readOpening(reply(copy), {
      language: "ko", lyrics: [{ text: "작은 모형 창을 닫아요", start: 0, end: 4 }],
    }), undefined);
  }
  assert.equal(readOpening({ ...reply(ko), status: "incomplete" }, input), undefined);
  assert.equal(readOpening({ steps: [] }, input), undefined);
});

test("one Vertex call uses the lightweight global route and no tools, history or Genkit startup", async t => {
  process.env.GCLOUD_PROJECT = "lymo-opening-transport-test";
  delete process.env.FUNCTIONS_EMULATOR;
  const app = admin.initializeApp({ projectId: process.env.GCLOUD_PROJECT,
    credential: { getAccessToken: async () => ({ access_token: "fixture", expires_in: 600 }) } });
  t.after(() => app.delete());
  const transport = t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "https://aiplatform.googleapis.com/v1beta1/projects/lymo-opening-transport-test/locations/global/interactions");
    assert.equal(init.headers.authorization, "Bearer fixture");
    assert.equal(new Headers(init.headers).get("api-revision"), "2026-05-20");
    assert.equal(init.headers["x-goog-user-project"], process.env.GCLOUD_PROJECT);
    assert.equal(init.redirect, "error");
    assert.equal(init.method, "POST");
    const body = JSON.parse(init.body);
    assert.equal(body.store, false);
    assert.equal(body.tools, undefined);
    assert.equal(body.model, "gemini-3.5-flash-lite");
    assert.deepEqual(body.generation_config, { max_output_tokens: 256, thinking_level: "minimal" });
    return Response.json(reply(ko));
  });
  assert.equal(await generateOpening(input, AbortSignal.timeout(500)), ko);
  assert.equal(transport.mock.callCount(), 1);
  transport.mock.mockImplementation(async () => new Response("private", { status: 429 }));
  await assert.rejects(generateOpening(input, AbortSignal.timeout(500)), e => e.status === 429 && !e.message.includes("private"));
  assert.equal(transport.mock.callCount(), 2);
  await assert.rejects(generateOpening(input, AbortSignal.abort()), { name: "AbortError" });
  process.env.FUNCTIONS_EMULATOR = "true";
  assert.equal(await generateOpening(input, AbortSignal.timeout(500)), undefined);
  assert.equal(transport.mock.callCount(), 2);
  assert.ok(!require.cache[require.resolve("genkit")]);
});

const base = { attempt: "attempt", ownerUid: "user", trackId: "track", language: "ko" };
const fields = storyFields({ title: "demo", artists: ["fixture"], album: null, albumArt: "" }, "track", "ko", "lrclib");
function pending(overrides = {}) {
  let record = { ...base, status: "PENDING", updatedAt: new Date().toISOString(), ...overrides };
  return { val: () => record, transaction: async fn => {
    const next = fn(record);
    if (next !== undefined) record = next;
    return { committed: next !== undefined, snapshot: { exists: () => !!record, val: () => record } };
  } };
}
const publish = ref => publishOpening({ ...base, ref }, fields, "story", ko, AbortSignal.timeout(1000));

for (const first of ["opening", "worker"]) {
  test(first + " first preserves ownership and shows a provisional overview until full results arrive", async () => {
    const ref = pending({ activeUntil: 123, queuedAt: 50 });
    const request = { ...base, ref, worker: "worker" };
    if (first === "opening") {
      assert.equal(await publish(ref), "queued");
      assert.equal(StoryRequestSchema.parse(ref.val()).status, "PENDING");
    }
    const claimed = await claimPendingRequest(request, 200);
    assert.equal(StoryRequestSchema.parse(claimed).status, "PENDING");
    if (first === "worker") assert.equal(await publish(ref), "published");
    assert.equal(await claimPendingRequest({ ...request, worker: "competitor" }, 300), undefined);
    const firstScreen = StoryRequestSchema.parse(ref.val());
    assert.equal(firstScreen.status, "IN_PROGRESS");
    assert.equal(firstScreen.overview, ko);
    assert.deepEqual(storyResult(ref.val(), "finished", false, 1700), {
      code: "finished", elapsedMs: 1500, queuedMs: 150, totalMs: 1650, recovered: false, notesRetry: false,
    });
    assert.equal(firstScreen.readyFields, undefined);
    assert.equal(firstScreen.generation, undefined);
    assert.equal(ref.val().worker, "worker");
    await publishPreview(request, "story", fields, { sectionBreaks: [1], readyFields: { sectionBreaks: true } }, 1, "shared", 4);
    assert.equal(ref.val().overview, ko);
    assert.equal(ref.val().progressRevision, 1);
    const proof = { storyId: "story", language: "ko", trackId: "track", opening: ko, openingVersion: documentKey(ko) };
    assert.deepEqual(ref.val().review, proof);
    await publishPreview(request, "story", fields, { overviewFull: "상세 해석", readyFields: { overview: true } }, 2, "shared", 4);
    assert.equal(ref.val().overviewFull, "상세 해석");
    assert.deepEqual(ref.val().review, { ...proof, previewVersion: "shared", lineMask: "0000" });
    await publishPreview(request, "story", fields, {
      sectionBreaks: [2, 0], sectionNotes: ["null", "null", "끝"], lyricTranslations: { 1: "번역" },
      wordNotes: [{ lyricIndex: 2, word: "test", note: "확인" }],
    }, 3, "shared", 4);
    assert.equal(await publish(ref), "superseded");
    assert.equal(await publishFinished(request, { storyId: "story" }), true);
    assert.equal(await publishFinished(request, { storyId: "stale" }), false);
    assert.equal(ref.val().storyId, "story");
    assert.deepEqual(ref.val().review, { ...proof, previewVersion: "shared", lineMask: "0111" });
    assert.equal(StoryRequestSchema.parse(ref.val()).status, "FINISHED");
    assert.equal(ref.val().overview, undefined);
  });
}

test("a late opening never rewrites a terminal, stale, unrelated or authoritative record", async () => {
  for (const change of [
    { status: "FINISHED" }, { status: "FAILED" }, { attempt: "another" }, { trackId: "another" },
    { language: "en" }, { ownerUid: "another" }, { storyId: "another" }, { overviewFull: "done" },
    { readyFields: { overview: true } }, { overview: "done" },
  ]) {
    const ref = pending(change);
    const before = ref.val();
    assert.equal(await publish(ref), "superseded");
    assert.equal(ref.val(), before);
  }
  const ref = pending({ worker: "worker", status: "IN_PROGRESS", progressRevision: 5, sectionNotesStatus: "READY",
    readyFields: { lyricTranslations: true }, lyricTranslations: ["번역"] });
  assert.equal(await publish(ref), "published");
  assert.deepEqual(ref.val().lyricTranslations, ["번역"]);
  assert.equal(ref.val().sectionNotesStatus, "READY");
  assert.equal(ref.val().progressRevision, 5);
});

test("recovery counters omit page content and never invent a missing start or admission time", () => {
  const record = { ownerUid: "sensitive", retrySectionNotes: true, updatedAt: "2026-01-01", trackTitle: "sensitive" };
  assert.deepEqual(storyResult(record, "AI_GENERATION_FAILED", true, 9000), {
    code: "AI_GENERATION_FAILED", recovered: true, notesRetry: true,
    elapsedMs: null, queuedMs: null, totalMs: null,
  });
  assert.equal(storyResult({ ...record, queuedAt: 4800 }, "finished", true, 9000).totalMs, 4200);
});
