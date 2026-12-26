const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  currentJob, insightRequestKey, shareInsight,
} = require("../../apps/functions/lib/apps/functions/src/domains/notification/flows/retrieveTrackNoti/shareInsight");
const { RetrieveTrackNotiInputSchema } = require("../../apps/functions/lib/packages/schemas/src/functions");

const song = { title: "Walk", artist: "Fiction", durationInSeconds: 60, language: "ko", supportsSources: true };
const input = RetrieveTrackNotiInputSchema.parse(song);
const pending = { attempt: "one", expiresAt: { toMillis: () => 60_000 } };

test("parsed requests are stable across reordered input and separated by user and context", () => {
  const reversed = RetrieveTrackNotiInputSchema.parse(Object.fromEntries(Object.entries(song).reverse()));
  const key = insightRequestKey("one", input);
  assert.equal(key, insightRequestKey("one", reversed));
  assert.notEqual(key, insightRequestKey("two", input));
  for (const [field, value] of Object.entries({
    title: "Walk (Live)", artist: "Other", durationInSeconds: 61, language: "en",
    supportsSources: false, datetime: "evening", weather: "snow",
  })) {
    assert.notEqual(key, insightRequestKey("one", { ...input, [field]: value }), field);
  }
});

test("leased notifications expire at the boundary, including completed and empty replies", () => {
  assert.deepEqual(currentJob(pending, 59_999), { attempt: "one", expires: 60_000 });
  assert.equal(currentJob(pending, 60_000), undefined);
  for (const data of [null, { trackId: "fixture", message: "ready" }]) {
    const result = { success: true, data };
    assert.deepEqual(currentJob({ ...pending, result }, 59_999), { attempt: "one", expires: 60_000, result });
    assert.equal(currentJob({ ...pending, result }, 60_000), undefined);
  }
});

test("invalid and failed replies cannot be replayed or keep the next caller waiting", () => {
  const failure = { success: false, error: "AI_GENERATION_FAILED" };
  for (const data of [
    null, {}, { ...pending, attempt: "" }, { ...pending, expiresAt: "past" },
    { ...pending, result: failure }, { ...pending, result: null },
    { ...pending, result: { success: true, data: { trackId: "bad/id", message: "hidden" } } },
  ]) assert.equal(currentJob(data, 0), undefined);
});

test("a lease whose commit was retried by the same request still generates once", async () => {
  let saved;
  let runs = 0;
  let commits = 0;
  const tx = {
    get: async () => ({ data: () => saved }),
    set: (_, data) => { saved = { ...data, expiresAt: { toMillis: () => data.expiresAt.getTime() } }; },
  };
  const db = {
    collection: () => ({ doc: () => ({}) }),
    runTransaction: async work => {
      const result = await work(tx);
      commits++;
      if (commits === 1) return work(tx); // write succeeded, acknowledgement was lost
      return result;
    },
  };
  const reply = { success: true, data: null };
  assert.deepEqual(await shareInsight(db, "one", input, async () => { runs++; return reply; }), reply);
  assert.equal(runs, 1);
  assert.deepEqual(saved.result, reply);
});

test("a quiet document times out at lease expiry and always detaches its listener", async () => {
  let detached = false;
  const expiry = Date.now() + 80;
  const ref = {
    onSnapshot: () => () => { detached = true; },
  };
  const db = {
    collection: () => ({ doc: () => ref }),
    runTransaction: async work => work({
      get: async () => ({ data: () => ({ attempt: "pending", expiresAt: { toMillis: () => expiry } }) }),
    }),
  };
  const call = shareInsight(db, "one", input, async () => assert.fail("lease is occupied"));
  await assert.rejects(call, err => err.code === "aborted");
  assert.ok(detached);
  assert.ok(Date.now() < expiry + 5_000);
});
