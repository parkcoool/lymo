const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createCallableRecovery, retryTransient } = require("../../apps/frontend/src/core/callableRecovery.ts");

const rejected = { code: "functions/unauthenticated" };
const fail = async () => { throw rejected; };

test("simultaneous 401s share one refresh, including a delayed first response", async () => {
  let refreshes = 0;
  let calls = 0;
  const run = createCallableRecovery(() => "owner", async () => { refreshes++; });
  const delayed = Promise.withResolvers();
  const late = run(async () => ++calls === 1 ? delayed.promise : "late");
  const requests = Array.from({ length: 5 }, () => {
    let first = true;
    return run(async () => {
      if (first) {
        first = false;
        return fail();
      }
      return "ok";
    });
  });
  assert.deepEqual(await Promise.all(requests), Array(5).fill("ok"));
  delayed.reject(rejected);
  assert.equal(await late, "late");
  assert.equal(refreshes, 1);
  await assert.rejects(run(fail), rejected);
  assert.equal(refreshes, 1);
});

test("a second 401 and a failed refresh never loop", async () => {
  for (const succeeds of [true, false]) {
    let calls = 0;
    let refreshes = 0;
    const run = createCallableRecovery(() => "owner", async () => {
      refreshes++;
      if (!succeeds) throw new Error("unavailable");
    });
    await assert.rejects(run(async () => { calls++; return fail(); }), rejected);
    await assert.rejects(run(fail), rejected);
    assert.equal(calls, succeeds ? 2 : 1);
    assert.equal(refreshes, 1);
  }
});

test("never replay under a different account, after cancellation, or on permission denial", async () => {
  for (const kind of ["changed", "cancelled", "denied", "signed-out"]) {
    const controller = new AbortController();
    let uid = kind === "signed-out" ? undefined : "owner";
    let calls = 0;
    let refreshes = 0;
    const run = createCallableRecovery(() => uid, async () => {
      refreshes++;
      if (kind === "changed") uid = "other";
      if (kind === "cancelled") controller.abort();
    });
    await assert.rejects(run(async () => {
      calls++;
      throw kind === "denied" ? { code: "permission-denied" } : rejected;
    }, controller.signal));
    assert.equal(calls, 1);
    assert.equal(refreshes, ["changed", "cancelled"].includes(kind) ? 1 : 0);
  }
});

test("only temporary failures receive one transport retry", () => {
  for (const code of ["functions/unavailable", "firestore/unavailable", "aborted", "deadline-exceeded", "internal"]) {
    assert.equal(retryTransient(0, { code }), true);
    assert.equal(retryTransient(1, { code }), false);
  }
  for (const code of ["not-found", "EXTERNAL_TRACK_NOT_FOUND", "TRACK_NOT_FOUND", "STORY_NOT_FOUND", "unauthenticated", "resource-exhausted"]) {
    assert.equal(retryTransient(0, { code }), false);
  }
});

test("a network retry after an account change never writes as the next user", async () => {
  let uid = "original";
  let sent = 0;
  const invoke = createCallableRecovery(() => uid, async () => {});
  const send = () => invoke(async () => { sent++; throw { code: "functions/unavailable" }; }, undefined, "original");
  await assert.rejects(send(), (error) => retryTransient(0, error));
  uid = "other";
  await assert.rejects(send(), /로그인/);
  uid = undefined;
  await assert.rejects(send(), /로그인/);
  assert.equal(sent, 1);
});

test("two screens serialize favorite retries for one account and story", async () => {
  const { MutationObserver, QueryClient } = require("@tanstack/react-query");
  const { favoriteMutationKey } = require("../../apps/frontend/src/entities/player/ui/StoryInfo/favoriteMutation.ts");
  const client = new QueryClient();
  const writes = [];
  const committed = Promise.withResolvers();
  const lost = Promise.withResolvers();
  const first = new MutationObserver(client, {
    ...favoriteMutationKey("song", "user-a"),
    async mutationFn(selected) {
      writes.push(selected);
      if (writes.length === 1) {
        committed.resolve();
        await lost.promise;
        throw { code: "functions/unavailable" };
      }
    },
    retry: retryTransient, retryDelay: 0,
  });
  const second = new MutationObserver(client, {
    ...favoriteMutationKey("song", "user-a"),
    mutationFn: async (selected) => { writes.push(selected); },
  });
  const request = first.mutate(true);
  await committed.promise;
  const cancel = second.mutate(false);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(writes, [true]);
  assert.equal(client.isMutating({ mutationKey: favoriteMutationKey("song", "user-a").mutationKey }), 2);
  assert.equal(client.isMutating({ mutationKey: favoriteMutationKey("song", "user-b").mutationKey }), 0);
  lost.resolve();
  await Promise.all([request, cancel]);
  assert.deepEqual(writes, [true, true, false]);
  client.clear();
});

test("favorite recovery reports only confirmed failures and distinguishes an offline result", async () => {
  const { QueryClient, QueryObserver } = require("@tanstack/react-query");
  const { reconcileFavorite } = require("../../apps/frontend/src/entities/player/ui/StoryInfo/favoriteMutation.ts");
  const client = new QueryClient();
  const queryKey = ["favorite", "song", "user"];
  client.setQueryData(queryKey, false);
  let result = true;
  const observer = new QueryObserver(client, {
    queryKey, retry: false, staleTime: Infinity,
    queryFn: async () => {
      if (result === undefined) throw new Error("offline");
      return result;
    },
  });
  const unsubscribe = observer.subscribe(() => {});
  const reconcile = () => reconcileFavorite(client, "song", "user", true);
  assert.equal(await reconcile(), "confirmed");
  result = false;
  assert.equal(await reconcile(), "failed");
  result = undefined;
  assert.equal(await reconcile(), "unknown");
  unsubscribe();
  assert.equal(await reconcile(), "inactive");
  client.clear();
});
