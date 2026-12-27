const assert = require("node:assert/strict");
const { test } = require("node:test");

process.env.FUNCTIONS_EMULATOR = "true";
process.env.GCLOUD_PROJECT = "demo-lymo";
const base = "../../apps/functions/lib/apps/functions/src/";
require(base + "config/firebase");
const { recognizeOnce } = require(base + "domains/track/flows/retrieveTrack/coalesce");

const song = { title: "Loop", artist: "Lines", durationInSeconds: 120 };
const success = { success: true, data: { id: "recording" } };

test("only one repeat shares a lookup in flight, scoped to exact user and metadata", async () => {
  let count = 0, release;
  const slow = new Promise(resolve => { release = resolve; });
  const start = () => ++count === 1 ? slow : Promise.resolve(success);
  const first = recognizeOnce("me", song, start);
  for (const [user, change] of [
    ["other", {}], ["me", { durationInSeconds: 121 }], ["me", { artist: "Else" }],
    ["me", { title: "Loop (Live)" }],
  ]) assert.notEqual(recognizeOnce(user, { ...song, ...change }, start), first);
  assert.equal(recognizeOnce("me", { ...song }, start), first);
  assert.equal(count, 5);
  assert.notEqual(recognizeOnce("me", song, start), first);
  assert.equal(count, 6);
  release(success);
  assert.equal(await first, success);
});

test("a late callback may reuse success or a definite miss briefly, never a transient failure", async t => {
  let now = 100;
  t.mock.method(Date, "now", () => now);
  for (const result of [success, { success: false, error: "EXTERNAL_TRACK_NOT_FOUND" }]) {
    const key = "user-" + result.success;
    const run = t.mock.fn(async () => result);
    assert.equal(await recognizeOnce(key, song, run), result);
    now += 240;
    assert.equal(await recognizeOnce(key, song, run), result);
    assert.equal(run.mock.callCount(), 1);
    await recognizeOnce(key, song, run);
    now += 601;
    await recognizeOnce(key, song, run);
    assert.equal(run.mock.callCount(), 3);
  }
  const retry = t.mock.fn(async () => ({ success: false, error: "TRACK_LOOKUP_FAILED" }));
  await recognizeOnce("temp", song, retry);
  await recognizeOnce("temp", song, retry);
  assert.equal(retry.mock.callCount(), 2);

  const denied = t.mock.fn(async () => { throw new Error("resource-exhausted"); });
  await assert.rejects(recognizeOnce("denied", song, denied), /resource-exhausted/);
  await assert.rejects(recognizeOnce("denied", song, denied), /resource-exhausted/);
  assert.equal(denied.mock.callCount(), 2);
});

test("an older rejection cannot remove a newer request for the same recording", async t => {
  let now = 0, reject;
  t.mock.method(Date, "now", () => now);
  const old = recognizeOnce("expiry", song, () => new Promise((_, r) => { reject = r; }));
  now = 4_001;
  const fresh = recognizeOnce("expiry", song, async () => success);
  reject(new Error("temporary"));
  await assert.rejects(old, /temporary/);
  assert.equal(recognizeOnce("expiry", song, () => assert.fail("should share")), fresh);
});
