import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

// Workers append synchronously before returning. CLI console output may arrive later.
const log = process.argv[2];
assert.ok(log, "Use tests/android/notification/start.sh --check");
assert.equal(readFileSync(log, "utf8"), "", "Each run needs its own empty fixture file");

// Only the Auth and Functions emulators, never an installed app or remote project.
const signup = await fetch("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-id", {
  method: "POST",
  body: JSON.stringify({ returnSecureToken: true }),
  headers: { "content-type": "application/json" },
  signal: AbortSignal.timeout(10_000),
  redirect: "error",
});
assert.equal(signup.status, 200);
const { idToken } = await signup.json();
assert.ok(idToken);

const url = "http://127.0.0.1:5001/demo-lymo/asia-northeast3/retrieveTrackNotiV2";
const data = {
  title: "달빛 산책", artist: "예시 가수", durationInSeconds: 60,
  language: "ko", supportsSources: false,
};
const results = await Promise.all([0, 660, 1050].map(async (offset) => {
  await delay(offset);
  const response = await fetch(url, {
    method: "POST",
    body: JSON.stringify({ data }),
    headers: { authorization: "Bearer " + idToken, "content-type": "application/json" },
    signal: AbortSignal.timeout(30_000),
    redirect: "error",
  });
  assert.equal(response.status, 200);
  const { result } = await response.json();
  assert.equal(result.success, true);
  assert.equal(result.data.trackId, "demo-43c296f762ac996a1350cbfd");
  assert.match(result.data.message, /^강물에 빌려준 걱정/);
  return result;
}));
assert.deepEqual(results[0], results[1]);
assert.deepEqual(results[1], results[2]);
const events = readFileSync(log, "utf8").trim().split("\n");
assert.equal(events.filter(event => event === "generate").length, 1, "Expected a single model call");
assert.equal(events.at(-1), "overlap", "The model should wait for two pending subscriptions");
console.log("PASS  Three authenticated replies, two pending subscriptions and one test model call.");
