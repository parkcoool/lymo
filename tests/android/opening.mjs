// Reproduce the opening in the Android demo with deterministic, local timings.
// The fixture owns the worker and never invokes a model, including during a retry.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
import admin from "firebase-admin";

Object.assign(process.env, {
  FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
  FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
  FIREBASE_DATABASE_EMULATOR_HOST: "127.0.0.1:9000",
  FUNCTIONS_EMULATOR: "true",
  GCLOUD_PROJECT: "demo-lymo",
});
const require = createRequire(import.meta.url);
const backend = "../../apps/functions/lib/apps/functions/src/";
const trigger = backend + "domains/story/triggers/onStoryRequestCreate/";
const { documentKey } = require(backend + "shared/http/callable");
const { claimPendingRequest, publishFinished, storyFields, storyRequestRef } = require(trigger + "utils");
const { publishOpening } = require(trigger + "opening");
const app = admin.initializeApp({
  projectId: "demo-lymo",
  databaseURL: "https://demo-lymo-default-rtdb.firebaseio.com",
});

async function exercise() {
  const { users } = await app.auth().listUsers(2);
  assert.equal(users.length, 1, "Use a clean demo Auth emulator with one local app user");
  const ownerUid = users[0].uid;
  const db = app.firestore();
  const { docs } = await db.collection("tracks").where("title", "==", "달빛 산책").get();
  assert.equal(docs.length, 1, "Run tests/android/seed.mjs first");
  const track = docs[0].data();
  const trackId = docs[0].id;
  assert.match(trackId, /^demo-[a-f0-9]+$/);
  assert.deepEqual(track.artists, ["예시 가수"]);
  const language = "ko";
  const stored = await db.doc(`stories/${trackId}-ko`).get();
  assert.equal(stored.get("trackId"), trackId);
  const ref = storyRequestRef(documentKey(ownerUid, language, trackId));
  const original = (await ref.get()).val();
  const record = { ownerUid, language, trackId };
  // Leave /attempt absent. Only this fixture will claim the pending worker.
  const request = { ...record, ref, worker: "local-android" };
  const queued = process.argv.includes("--queued");
  try {
    const now = Date.now();
    await ref.set({ ...record, status: "PENDING", updatedAt: new Date(now).toISOString(), activeUntil: now + 330_000 });
    if (!queued) assert.ok(await claimPendingRequest(request, now));
    await stored.ref.delete();
    console.log("READY");
    const go = await Promise.race([
      new Promise(resolve => {
        process.stdin.once("end", () => resolve(null));
        process.stdin.once("data", data => resolve(data.toString().trim()));
      }),
      delay(45_000, null, { ref: false }),
    ]);
    process.stdin.pause();
    assert.equal(go, "GO");
    await delay(3000);
    const fields = storyFields(track, trackId, language, "lrclib");
    const result = await publishOpening(request, fields, stored.id,
      "화자는 걱정을 잠시 내려놓고 자기 발소리에 귀를 기울여요.", AbortSignal.timeout(2000));
    assert.equal(result, queued ? "queued" : "published");
    console.log(result);
    await delay(6000);
    if (queued) assert.ok(await claimPendingRequest(request, Date.now()));
    await delay(4000);
    await stored.ref.set(stored.data());
    await publishFinished(request, { storyId: stored.id });
    await delay(2500);
    console.log("FINISHED");
  } finally {
    if (!(await stored.ref.get()).exists) await stored.ref.set(stored.data());
    await ref.set(original);
  }
}

try {
  await exercise();
} finally {
  await app.delete();
}
