const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { test } = require("node:test");
const { setTimeout: delay } = require("node:timers/promises");
const { initializeTestEnvironment, assertFails, assertSucceeds } = require("@firebase/rules-unit-testing");
const { initializeApp, deleteApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getDatabase } = require("firebase-admin/database");
const { aiModels } = require("../../apps/functions/lib/apps/functions/src/config/aiModels");

const projectId = "demo-lymo";
const databaseURL = `https://${projectId}-default-rtdb.firebaseio.com`;

async function anonUser() {
  const origin = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST ?? "127.0.0.1:9099"}`;
  const response = await fetch(`${origin}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-id`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ returnSecureToken: true }),
    signal: AbortSignal.timeout(10_000),
  });
  assert.ok(response.ok, await response.clone().text());
  return response.json();
}

function functionsURL(name) {
  return `http://127.0.0.1:5001/${projectId}/asia-northeast3/${name}`;
}

async function invoke(name, data, user) {
  const response = await fetch(functionsURL(name), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(user ? { authorization: `Bearer ${user.idToken}` } : {}),
    },
    body: JSON.stringify({ data }),
    signal: AbortSignal.timeout(15_000),
  });
  return response.json();
}

async function readRequestAs(user, requestId = "", patch) {
  const host = process.env.FIREBASE_DATABASE_EMULATOR_HOST ?? "127.0.0.1:9000";
  const path = requestId ? `storyRequestsV2/${requestId}` : "storyRequestsV2";
  const url = new URL(`http://${host}/${path}.json`);
  url.searchParams.set("ns", `${projectId}-default-rtdb`);
  if (user) url.searchParams.set("auth", user.idToken);

  const response = await fetch(url, {
    method: patch ? "PATCH" : "GET",
    body: patch ? JSON.stringify(patch) : undefined,
    signal: AbortSignal.timeout(10_000),
  });
  return { status: response.status, body: await response.json() };
}

async function waitForTerminal(ref) {
  for (let attempt = 0; attempt < 120; attempt++) {
    const status = (await ref.get()).val();
    if (status?.status === "FINISHED" || status?.status === "FAILED") return status;
    await delay(250);
  }
  assert.fail("Story request did not reach a terminal state");
}

test("Firebase rules and callables preserve owner boundaries and server-owned state", { timeout: 120_000 }, async (t) => {
  const env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
  });
  const app = initializeApp({ projectId, databaseURL });
  t.after(async () => {
    await env.cleanup();
    await deleteApp(app);
  });

  const db = getFirestore(app);
  const rtdb = getDatabase(app);
  const [user, other] = await Promise.all([anonUser(), anonUser()]);
  const ownerContext = env.authenticatedContext(user.localId);
  const otherContext = env.authenticatedContext(other.localId);
  const publicContext = env.unauthenticatedContext();
  const ownerFirestore = ownerContext.firestore();

  const trackId = "test-track";
  const storyId = "legacy-story-id";
  const trackRef = db.doc(`tracks/${trackId}`);
  const storyRef = db.doc(`stories/${storyId}`);
  const summaryRef = db.doc(`trackSummaries/${trackId}`);
  const disabledInsight = {
    scores: { trivia: 0, depth: 0, impact: 0 },
    generation: aiModels.notification,
  };
  const fixtureTrack = {
    title: "Fixture",
    artists: ["Fixture artist"],
    album: null,
    albumArt: "",
    createdAt: "2026-01-01T00:00:00.000Z",
    publishedAt: null,
    durationInSeconds: 15,
    lyrics: { lrclib: [
      { start: 0, end: 8, text: "오늘 I waited for you" },
      { start: 8, end: 15, text: "처음처럼 또" },
    ] },
    stats: { favoriteCount: 4, viewCount: 12 },
    storyCount: 3,
    scores: { trivia: 0, depth: 0, impact: 0 },
    insightScores: {
      koLyricsOnly: disabledInsight,
      enLyricsOnly: disabledInsight,
      koWithSources: disabledInsight,
      enWithSources: disabledInsight,
    },
  };
  const fixtureSearch = {
    title: fixtureTrack.title,
    artist: fixtureTrack.artists[0],
    durationInSeconds: fixtureTrack.durationInSeconds,
  };

  await trackRef.set(fixtureTrack);
  await db.doc("retrieveTrackCaches/legacy-cache").set({ ...fixtureSearch, trackId, createdAt: new Date() });
  const legacyStory = {
    trackId,
    trackTitle: fixtureTrack.title,
    trackArtists: fixtureTrack.artists,
    trackAlbum: null,
    trackAlbumArt: "",
    userId: "bot",
    userName: "__BOT__",
    userAvatar: null,
    language: "ko",
    lyricsProvider: "lrclib",
    updatedAt: fixtureTrack.createdAt,
    stats: { favoriteCount: 4, viewCount: 12 },
    overview: "개요",
    sectionBreaks: [],
    sectionNotes: [null],
    lyricTranslations: ["오늘 너를 기다렸어", null],
    wordNotes: [],
    legacyEditorialMarker: "saved-without-generation-metadata",
  };
  await storyRef.set(legacyStory);
  await storyRef.collection("buckets").doc("1").set({
    start: 5,
    end: 10,
    counts: { "🔥": 2, "🥰": -2 },
  });

  // The CLI gives background endpoints a generation suffix during emulator discovery.
  await db.doc("maintenance/trackSummariesV7").set({ complete: true, cursor: "zzz" });
  const backfill = await fetch(functionsURL("backfillTrackSummaries-0"), {
    method: "POST",
    headers: { "X-CloudScheduler-JobName": "demo-track-summary-backfill" },
    signal: AbortSignal.timeout(15_000),
  });
  assert.ok(backfill.ok, await backfill.clone().text());
  const backfillState = (await db.doc("maintenance/trackSummariesV8").get()).data();
  assert.equal(backfillState?.complete, true);
  assert.equal(backfillState?.skippedCount, 0);
  const summary = (await summaryRef.get()).data();
  assert.equal(Object.hasOwn(summary, "lyrics"), false);
  assert.deepEqual(summary.stats, fixtureTrack.stats);
  assert.equal(summary.firstLineAt, 0);
  assert.equal(summary.lineCount, 2);
  assert.equal(summary.storyCount, 3);
  assert.ok(summary.searchTerms.includes("fixt"));
  const { catalogTerms } = require("../../apps/functions/lib/apps/functions/src/shared/tools/catalogTerms");
  const walk = db.doc("trackSummaries/evening");
  await walk.set({ ...summary, title: "달빛산책", artists: ["별빛"], searchTerms: catalogTerms("달빛산책", ["별빛"]) });
  for (const query of ["산책 별빛", "별빛 산책", "빛산", "산책", "산책길"]) {
    const items = (await invoke("searchCatalog", { query, catalogOnly: true }, user)).result.items;
    assert.deepEqual(items.map(item => item.trackId), query === "산책길" ? [] : [walk.id], query);
  }
  await walk.delete();
  // More matches for the common term than the whole page budget. The
  // original selective prefix must still get a turn after the union fills.
  const noisy = Array.from({ length: 161 }, (_, i) => db.doc("trackSummaries/common-" + i));
  const target = db.doc("trackSummaries/zz-violet");
  const seed = db.batch();
  const common = { ...summary, title: "The Song", artists: ["Other"], searchTerms: catalogTerms("The Song", ["Other"]) };
  for (const ref of noisy) seed.set(ref, common);
  seed.set(target, { ...summary, title: "Violet Sky", artists: ["The Stars"], searchTerms: catalogTerms("Violet Sky", ["The Stars"]) });
  await seed.commit();
  for (const query of ["the violet", "violet the"]) {
    const items = (await invoke("searchCatalog", { query, catalogOnly: true }, user)).result.items;
    assert.deepEqual(items.map(item => item.trackId), [target.id], query);
  }
  // When the common word is as long as the selective one, scanning
  // the identical union twice would still miss this leading match.
  const extra = Array.from({ length: 160 }, (_, i) => db.doc("trackSummaries/more-" + i));
  const sky = db.batch();
  for (const ref of extra) sky.set(ref, common);
  sky.set(target, { ...summary, title: "Skyline", artists: ["The Stars"], searchTerms: catalogTerms("Skyline", ["The Stars"]) });
  await sky.commit();
  for (const query of ["the sky", "sky the"]) {
    const items = (await invoke("searchCatalog", { query, catalogOnly: true }, user)).result.items;
    assert.deepEqual(items.map(item => item.trackId), [target.id], query);
  }
  // A short or empty second group should return unused capacity. This
  // interior match only has a "the" prefix, after >240 such candidates.
  const sparseCatalog = db.batch();
  for (const ref of extra.slice(90)) sparseCatalog.delete(ref);
  sparseCatalog.set(target, { ...summary, title: "The Blue", artists: ["Dusky"], searchTerms: catalogTerms("The Blue", ["Dusky"]) });
  await sparseCatalog.commit();
  for (const query of ["the sky", "sky the"]) {
    const items = (await invoke("searchCatalog", { query, catalogOnly: true }, user)).result.items;
    assert.deepEqual(items.map(item => item.trackId), [target.id], query);
  }
  const tie = db.batch();
  for (const ref of extra) tie.delete(ref);
  const light = { ...summary, title: "첫별빛", artists: ["강"], searchTerms: catalogTerms("첫별빛", ["강"]) };
  for (const ref of noisy) tie.set(ref, light);
  tie.set(target, { ...summary, title: "산책길", artists: ["밤별빛"], searchTerms: catalogTerms("산책길", ["밤별빛"]) });
  await tie.commit();
  for (const query of ["산책 별빛", "별빛 산책"]) {
    const items = (await invoke("searchCatalog", { query, catalogOnly: true }, user)).result.items;
    assert.deepEqual(items.map(item => item.trackId), [target.id], query);
  }
  await target.delete();
  // The same 80 documents match both the full prefix and the interior
  // bigram. They must not take all 160 slots ahead of a real match.
  const overlap = db.batch();
  const sameTitle = { ...summary, title: "산책길", artists: ["강"], searchTerms: catalogTerms("산책길", ["강"]) };
  for (const ref of noisy.slice(0, 80)) overlap.set(ref, sameTitle);
  overlap.set(walk, { ...summary, title: "달빛산책길", artists: ["별"], searchTerms: catalogTerms("달빛산책길", ["별"]) });
  await overlap.commit();
  for (const query of ["산책길 별", "별 산책길"]) {
    const items = (await invoke("searchCatalog", { query, catalogOnly: true }, user)).result.items;
    assert.deepEqual(items.map(item => item.trackId), [walk.id], query);
  }
  // An interior fragment must not displace an exact name or a leading
  // match, whether they occur on the first page or near the end.
  const order = db.batch();
  const titles = [...noisy.slice(0, 90), target, walk];
  for (const [i, ref] of titles.entries()) {
    const title = ref === walk ? "사랑" : ref === target ? "사랑해" : i === 0 ? "사랑으로" : "첫사랑" + i;
    order.set(ref, { ...summary, title, artists: ["!!!"], searchTerms: catalogTerms(title, ["!!!"]) });
  }
  await order.commit();
  for (const query of ["사랑", "사랑 !!!", "!!! 사랑"]) {
    const ordered = (await invoke("searchCatalog", { query, catalogOnly: true }, user)).result.items;
    assert.equal(ordered.length, 20);
    assert.deepEqual(ordered.slice(0, 3).map(item => item.title), ["사랑", "사랑으로", "사랑해"], query);
  }
  // A legacy summary on a later page is discoverable through an interior
  // pair even though the prefix used for ranking was never indexed.
  await target.update({ title: "첫사랑", artists: ["사랑나무"], searchTerms: ["~사랑"] });
  const legacyRank = (await invoke("searchCatalog", { query: "사랑", catalogOnly: true }, user)).result.items;
  assert.deepEqual(legacyRank.slice(0, 3).map(item => item.trackId), [walk.id, noisy[0].id, target.id]);
  const cleanup = db.batch();
  for (const ref of [...noisy, target, walk]) cleanup.delete(ref);
  await cleanup.commit();
  const symbol = db.doc("trackSummaries/symbol-only-label");
  await symbol.set({ ...summary, title: "+", artists: ["!!!"], searchTerms: catalogTerms("+", ["!!!"]) });
  for (const query of ["＋", "!!!", "!"]) {
    const items = (await invoke("searchCatalog", { query, catalogOnly: true }, user)).result.items;
    assert.deepEqual(items.map(item => item.trackId), query === "!" ? [] : [symbol.id]);
  }
  const crowded = Array.from({ length: 25 }, (_, i) => db.doc("trackSummaries/crowded-" + i));
  const matchesSymbol = db.doc("trackSummaries/z-last-match");
  await Promise.all([...crowded, matchesSymbol].map(ref => {
    const artists = [ref === matchesSymbol ? "!!!" : "Ordinary"];
    return ref.set({ ...summary, title: "Sunrise", artists, searchTerms: catalogTerms("Sunrise", artists) });
  }));
  for (const query of ["Sunrise !!!", "！！！ Sunrise", "!!! Sun", "！ ！！ Sunrise", "Sunrise ！！ ！", "Sunrise - !!!", "!!! — Sunrise"]) {
    const items = (await invoke("searchCatalog", { query, catalogOnly: true }, user)).result.items;
    assert.deepEqual(items.map(item => item.trackId), [matchesSymbol.id]);
  }
  await matchesSymbol.update({ searchTerms: ["#!!!", "sunrise"] });
  const legacy = (await invoke("searchCatalog", { query: "!!! Sunrise", catalogOnly: true }, user)).result;
  assert.deepEqual(legacy.items.map(item => item.trackId), [matchesSymbol.id]);
  await Promise.all([...crowded, matchesSymbol, symbol].map(ref => ref.delete()));
  const search = (await invoke("searchCatalog", { query: "FIX artist" }, user)).result;
  assert.equal(search.items[0].trackId, trackId);
  assert.equal(search.items[0].timed, true);
  assert.equal("lyrics" in search.items[0], false);
  assert.equal((await invoke("searchCatalog", { query: "xxx" }, user)).result.items.length, 0);
  assert.equal((await invoke("searchCatalog", { query: "Fixture" })).error.status, "UNAUTHENTICATED");
  assert.equal((await invoke("searchCatalog", { query: " " }, user)).error.status, "INVALID_ARGUMENT");
  assert.equal((await invoke("openCatalogTrack", { providerId: 123, fingerprint: "0".repeat(64) }, user)).error.status, "NOT_FOUND");
  await assertSucceeds(ownerFirestore.doc(summaryRef.path).get());
  await assertFails(publicContext.firestore().doc(summaryRef.path).get());

  assert.equal((await invoke("retrieveTrackV2", { trackId })).error.status, "UNAUTHENTICATED");
  const trackLookup = await invoke("retrieveTrackV2", { trackId }, user);
  assert.equal(trackLookup.result?.data?.id, trackId, JSON.stringify(trackLookup));
  const legacyLookup = await invoke("retrieveTrackV2", fixtureSearch, user);
  assert.deepEqual(legacyLookup.result, trackLookup.result);
  const directKey = require("node:crypto").createHash("sha256")
    .update(JSON.stringify([fixtureSearch.title, fixtureSearch.artist, fixtureSearch.durationInSeconds])).digest("hex");
  await db.doc("retrieveTrackCaches/" + directKey).set({ ...fixtureSearch, trackId });
  await db.doc("retrieveTrackCaches/legacy-cache").delete();
  const directLookup = await invoke("retrieveTrackV2", fixtureSearch, user);
  assert.deepEqual(directLookup.result, trackLookup.result);
  const notificationInput = { ...fixtureSearch, language: "ko" };
  assert.equal((await invoke("retrieveTrackNotiV2", notificationInput)).error.status, "UNAUTHENTICATED");
  assert.deepEqual((await invoke("retrieveTrackNotiV2", notificationInput, user)).result, {
    success: true,
    data: null,
  });
  assert.deepEqual((await invoke("retrieveTrackNotiV2", {
    ...notificationInput,
    language: "en",
    supportsSources: true,
  }, user)).result, {
    success: true,
    data: null,
  });
  // Replayed results must still pass authentication, input validation and quota checks.
  const { documentKey } = require("../../apps/functions/lib/apps/functions/src/shared/http/callable");
  const quotaKey = documentKey("retrieveTrackNoti", user.localId);
  const quota = db.doc("callableQuotas/" + quotaKey);
  assert.equal((await invoke("retrieveTrackNotiV2", notificationInput)).error.status, "UNAUTHENTICATED");
  assert.equal((await invoke("retrieveTrackNotiV2", {
    ...notificationInput, language: "invalid",
  }, user)).error.status, "INVALID_ARGUMENT");
  const hour = () => Math.floor(Date.now() / 3_600_000);
  const limitedCall = async (window) => {
    await quota.set({ window, count: 12 }, { merge: true });
    return invoke("retrieveTrackNotiV2", notificationInput, user);
  };
  const window = hour();
  const blocked = await limitedCall(window);
  const check = window === hour() ? blocked : await limitedCall(hour());
  assert.equal(check.error.status, "RESOURCE_EXHAUSTED");

  assert.equal((await invoke("requestStory", { trackId, language: "ko" })).error.status, "UNAUTHENTICATED");
  assert.equal((await invoke("requestStory", { trackId, language: "ko", ownerUid: other.localId }, user)).error.status, "INVALID_ARGUMENT");
  assert.equal((await invoke("requestStory", { trackId: [trackId], language: "ko" }, user)).error.status, "INVALID_ARGUMENT");
  assert.equal((await invoke("requestStory", { trackId, language: "ko", extra: "x".repeat(9_000) }, user)).error.status, "INVALID_ARGUMENT");

  const sectionRetry = {
    trackId,
    language: "ko",
    retrySectionNotes: true,
    sectionNotesAttempt: "0aa640f8-33aa-45e0-8fce-b559d39094de",
  };
  assert.equal((await invoke("requestStory", sectionRetry)).error.status, "UNAUTHENTICATED");
  assert.equal((await invoke("requestStory", { ...sectionRetry, sectionNotesAttempt: "invalid" }, user)).error.status, "INVALID_ARGUMENT");
  assert.equal((await invoke("requestStory", { ...sectionRetry, retry: true }, user)).error.status, "INVALID_ARGUMENT");

  const [first, same] = await Promise.all([
    invoke("requestStory", { trackId, language: "ko" }, user),
    invoke("requestStory", { trackId, language: "ko" }, user),
  ]);
  assert.ok(first.result?.requestId, JSON.stringify(first));
  assert.equal(first.result.requestId, same.result.requestId);
  const requestId = first.result.requestId;
  const requestRef = rtdb.ref(`storyRequestsV2/${requestId}`);
  const finished = await waitForTerminal(requestRef);
  assert.deepEqual(finished, {
    ownerUid: user.localId,
    status: "FINISHED",
    storyId,
    updatedAt: finished.updatedAt,
  });
  assert.deepEqual((await trackRef.get()).data(), fixtureTrack);
  assert.deepEqual((await storyRef.get()).data(), legacyStory);
  assert.deepEqual(await readRequestAs(user, requestId), { status: 200, body: finished });
  assert.equal((await readRequestAs(other, requestId)).status, 401);
  assert.equal((await readRequestAs(null, requestId)).status, 401);
  assert.equal((await readRequestAs(user, requestId, { status: "FAILED" })).status, 401);
  assert.equal((await readRequestAs(user)).status, 401);

  const retryTarget = "retry-track";
  const firstRetry = await invoke("requestStory", { trackId: retryTarget, language: "ko" }, user);
  assert.ok(firstRetry.result?.requestId, JSON.stringify(firstRetry));
  const retryRef = rtdb.ref(`storyRequestsV2/${firstRetry.result.requestId}`);
  const failed = await waitForTerminal(retryRef);
  assert.equal(failed.status, "FAILED");
  assert.equal(failed.errorCode, "TRACK_NOT_FOUND");
  assert.deepEqual((await invoke("requestStory", { trackId: retryTarget, language: "ko" }, user)).result, firstRetry.result);
  assert.deepEqual((await retryRef.get()).val(), failed);
  assert.equal((await readRequestAs(other, firstRetry.result.requestId, { status: "PENDING" })).status, 401);

  await db.doc(`tracks/${retryTarget}`).set(fixtureTrack);
  const repairedStoryId = "retry-legacy-story-id";
  await db.doc(`stories/${repairedStoryId}`).set({ ...(await storyRef.get()).data(), trackId: retryTarget });
  const oldOpening = { storyId: repairedStoryId, trackId: retryTarget, language: "ko",
    opening: "이전 앱의 요약", previewVersion: "old-draft" };
  await retryRef.child("review").set(oldOpening);
  const retryInput = { trackId: retryTarget, language: "ko", retry: true };
  const retries = await Promise.all([
    invoke("requestStory", retryInput, user),
    invoke("requestStory", retryInput, user),
  ]);
  assert.deepEqual(retries.map(({ result }) => result), [firstRetry.result, firstRetry.result]);
  const recovered = await waitForTerminal(retryRef);
  assert.equal(recovered.storyId, repairedStoryId);
  assert.deepEqual(recovered.review, { storyId: repairedStoryId, trackId: retryTarget, language: "ko",
    opening: oldOpening.opening, openingVersion: documentKey(oldOpening.opening) });
  const receipts = await db.collection("storyCompletionReceipts").where("storyId", "==", repairedStoryId).get();
  assert.equal(receipts.size, 1);

  const favoriteRef = storyRef.collection("favorites").doc(user.localId);
  const reactionOp = { storyId, timestampInSeconds: 5.4, type: "emoji", content: "🔥", operationId: "retry-id" };
  await assertFails(ownerFirestore.doc(storyRef.path).update({ "stats.favoriteCount": 99 }));
  await assertFails(ownerFirestore.doc(trackRef.path).update({ "stats.viewCount": 99 }));
  await assertFails(ownerFirestore.doc(favoriteRef.path).set({ userId: user.localId }));
  await assertFails(ownerFirestore.doc(`${storyRef.path}/buckets/1`).set({ start: 5, end: 10, counts: {} }));
  await assertFails(ownerFirestore.doc(`${storyRef.path}/reactions/manual`).set({ userId: user.localId }));

  const favorites = await Promise.all([
    invoke("setFavorite", { storyId, favorite: true }, user),
    invoke("setFavorite", { storyId, favorite: true }, user),
  ]);
  assert.deepEqual(favorites.map(({ result }) => result), [
    { favorite: true, favoriteCount: 5 }, { favorite: true, favoriteCount: 5 },
  ]);
  assert.equal((await summaryRef.get()).data().stats.favoriteCount, 5);
  await assertSucceeds(ownerFirestore.doc(favoriteRef.path).get());
  await assertFails(otherContext.firestore().doc(favoriteRef.path).get());
  const page = (await invoke("listFavorites", {}, user)).result;
  assert.deepEqual(page.items, [{ storyId, trackId, title: "Fixture", artists: ["Fixture artist"], language: "ko", albumArt: "" }]);
  assert.equal(page.next, null);
  assert.deepEqual((await invoke("listFavorites", {}, other)).result.items, []);
  assert.equal((await invoke("listFavorites", { userId: user.localId }, other)).error.status, "INVALID_ARGUMENT");
  assert.equal((await invoke("listFavorites", { after: storyId }, other)).error.status, "FAILED_PRECONDITION");
  assert.equal((await invoke("listFavorites", {})).error.status, "UNAUTHENTICATED");
  assert.equal((await invoke("setFavorite", { storyId, favorite: false }, user)).result.favoriteCount, 4);
  assert.equal((await summaryRef.get()).data().stats.favoriteCount, 4);
  assert.deepEqual((await invoke("listFavorites", {}, user)).result.items, []);

  const views = await Promise.all([
    invoke("recordStoryView", { storyId }, user),
    invoke("recordStoryView", { storyId }, user),
  ]);
  assert.deepEqual(views.map(({ result }) => result.viewCount), [13, 13]);
  assert.equal((await summaryRef.get()).data().stats.viewCount, 13);

  const reactions = await Promise.all([
    invoke("createReaction", reactionOp, user),
    invoke("createReaction", reactionOp, user),
  ]);
  assert.deepEqual(reactions.map(({ result }) => result.bucket.counts), [{ "🔥": 3 }, { "🔥": 3 }]);
  const raw = (await storyRef.collection("reactions").get()).docs;
  assert.equal(raw.length, 1);
  assert.equal(raw[0].data().userId, user.localId);
  await assertFails(ownerFirestore.doc(raw[0].ref.path).get());
  await assertSucceeds(ownerFirestore.doc(`${storyRef.path}/buckets/1`).get());

  const invalid = await invoke("createReaction", { ...reactionOp, operationId: "past-end", timestampInSeconds: 15 }, user);
  assert.equal(invalid.error.status, "INVALID_ARGUMENT");
  const sparse = await invoke("createReaction", { ...reactionOp, operationId: "first-in-bucket", timestampInSeconds: 11 }, user);
  assert.deepEqual(sparse.result, { bucketId: "2", bucket: { start: 10, end: 15, counts: { "🔥": 1 } } });
});

test("AI flags are private, bounded, idempotent and available during generation", { timeout: 50_000 }, async t => {
  assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? "", /^(?:127\.0\.0\.1|localhost|0\.0\.0\.0):8080$/);
  const { cleanExpiredServerData } = require("../../apps/functions/lib/apps/functions/src/domains/maintenance/scheduled");
  const { documentKey } = require("../../apps/functions/lib/apps/functions/src/shared/http/callable");
  const env = await initializeTestEnvironment({ projectId, firestore: { rules: readFileSync("firestore.rules", "utf8") } });
  const app = initializeApp({ projectId, databaseURL });
  t.after(async () => {
    await env.cleanup();
    await deleteApp(app);
  });
  const db = getFirestore(app);
  const [user, other] = await Promise.all([anonUser(), anonUser()]);
  const trackId = "flag-track";
  const storyId = "flag-story";
  const track = db.doc("tracks/" + trackId);
  const story = db.doc("stories/" + storyId);
  const savedAt = new Date().toISOString();
  const input = { trackId, storyId, language: "ko", line: 0, reason: "translation", stage: "saved", version: savedAt };
  const call = (data, owner = user) => invoke("reportStory", data, owner);
  const flags = db.collection("storyReports");
  assert.equal((await call(input, null)).error.status, "UNAUTHENTICATED");
  assert.equal((await call(input)).error.status, "NOT_FOUND");
  for (const extra of [{ reason: "free" }, { line: -1 }, { line: 300 }, { line: 0.5 }, { text: "private" },
    { userId: "private" }, { trackId: "../" }, { extra: {} }]) {
    assert.equal((await call({ ...input, ...extra })).error.status, "INVALID_ARGUMENT");
  }
  await track.set({ title: "Local", artists: [], album: null, albumArt: "", durationInSeconds: 10, publishedAt: null,
    createdAt: new Date().toISOString(), storyCount: 1, stats: { favoriteCount: 0, viewCount: 0 },
    lyrics: { lrclib: [{ start: 0, end: 10, text: "private text" }] } });
  const fields = { trackId, language: "ko", lyricsProvider: "lrclib", userId: "author", updatedAt: savedAt };
  await story.set(fields);
  assert.equal((await call(input)).error.status, "NOT_FOUND");
  await story.update({ userId: "bot" });
  assert.equal((await call({ ...input, language: "en" })).error.status, "NOT_FOUND");
  assert.equal((await call({ ...input, line: 1 })).error.status, "INVALID_ARGUMENT");
  const responses = await Promise.all([call(input), call(input), call(input, other)]);
  for (const res of responses) assert.deepEqual(res.result, { accepted: true });
  const match = await flags.where("storyId", "==", storyId).get();
  assert.equal(match.size, 1);
  const doc = match.docs[0];
  const { createdAt, expiresAt, ...publicFields } = doc.data();
  assert.deepEqual(publicFields, input);
  assert.equal(expiresAt.toMillis() - createdAt.toMillis(), 30 * 86400_000);
  assert.deepEqual((await call(input)).result, { accepted: true });
  assert.deepEqual((await doc.ref.get()).data(), doc.data());
  for (const ctx of [env.authenticatedContext(user.localId), env.authenticatedContext(other.localId), env.unauthenticatedContext()]) {
    const direct = ctx.firestore().doc(doc.ref.path);
    await assertFails(direct.get());
    await assertFails(direct.set({ storyId }));
    await assertFails(direct.delete());
  }
  const previewId = documentKey(trackId, "ko", "bot");
  const requestId = documentKey(user.localId, "ko", "Fixture", "Singer", 60);
  const openingVersion = documentKey("먼저 도착한 해석");
  const preview = { storyId: previewId, trackId, language: "ko", reason: "unsafe",
    stage: "opening", requestId, version: openingVersion };
  const claim = db.doc("storyOpeningClaims/" + previewId);
  const job = db.doc("storyGenerationJobs/" + previewId);
  await claim.set({ createdAt: new Date() });
  await track.update({ "lyrics.none": [{ start: 0, end: 10, text: "old text" }],
    "lyrics.lrclib": [{ start: 0, end: 5, text: "private text" },
    { start: 5, end: 10, text: "private text" }] });
  await job.set({ expiresAt: new Date(Date.now() + 86400000), reviewVersion: "shared", checkpoint: {
    overview: { value: "검토할 개요", groundedFacts: [] },
    lyricTranslations: ["해당 번역", "다른 줄"],
    sectionBreaks: [0], sectionNotes: { value: ["첫 문단", "다른 문단"], groundedFacts: [] },
  } });
  assert.equal((await call(preview)).error.status, "NOT_FOUND");
  const owned = getDatabase(app).ref("storyRequestsV2/" + requestId);
  await owned.set({ ownerUid: user.localId, updatedAt: savedAt, status: "FINISHED", storyId: previewId,
    review: { storyId: previewId, trackId, language: "ko", opening: "먼저 도착한 해석", openingVersion, previewVersion: "shared" } });
  assert.equal((await call(preview, other)).error.status, "NOT_FOUND");
  await db.doc("stories/" + previewId).set({ ...fields, userId: "bot", lyricsProvider: "none" });
  assert.deepEqual((await call(preview)).result, { accepted: true });
  const partial = { ...preview, stage: "preview", version: "shared" };
  assert.deepEqual((await call(partial)).result, { accepted: true });
  assert.equal((await call({ ...partial, line: 0 })).error.status, "NOT_FOUND");
  await owned.child("review/lineMask").set("0");
  assert.equal((await call({ ...partial, line: 0 })).error.status, "NOT_FOUND");
  await owned.child("review/lineMask").set("11");
  assert.deepEqual((await call({ ...partial, line: 0 })).result, { accepted: true });
  assert.deepEqual((await call({ ...input, storyId: previewId, reason: "unsafe", line: undefined })).result, { accepted: true });
  const otherId = documentKey(other.localId, "ko", trackId);
  const secondary = getDatabase(app).ref("storyRequestsV2/" + otherId);
  await secondary.set({ ...(await owned.get()).val(), ownerUid: other.localId });
  assert.deepEqual((await call({ ...partial, requestId: otherId }, other)).result, { accepted: true });
  const lineRef = flags.doc(documentKey(previewId, "preview", "shared", 0, "unsafe"));
  const initialReport = (await lineRef.get()).data();
  assert.equal(initialReport.output.explanations, undefined);
  await job.update({ "checkpoint.wordNotes": [{ lyricIndex: 0, word: "private text", note: "첫 풀이" }] });
  assert.deepEqual((await call({ ...partial, requestId: otherId, line: 0 }, other)).result, { accepted: true });
  const revised = (await lineRef.get()).data();
  assert.deepEqual(revised, { ...initialReport, output: { ...initialReport.output,
    explanations: [{ index: 0, note: "첫 풀이" }] } });
  // A report started before completion can finish after the shared job disappears.
  await job.delete();
  assert.equal((await call({ ...partial, reason: "source" })).error.status, "NOT_FOUND");
  await db.doc("stories/" + previewId).update({ previewVersion: "shared", overview: "검토할 개요" });
  assert.deepEqual((await call({ ...partial, reason: "source" })).result, { accepted: true });
  // The preview and the saved version both predate this reviewed repair.
  // Neither receipt may acquire translations the reporter never saw.
  const { complete } = require("../../scripts/complete-story-gaps.cjs");
  const previewRef = db.doc("stories/" + previewId);
  await previewRef.update({ lyricTranslations: [null] });
  const repair = await complete(db, { storyId: previewId, trackId, updatedAt: savedAt, reviewedIndices: [0] }, {
    generateLyricsTranslationsFlow: async () => ["나중에 추가한 번역"], model: { promptVersion: "fixture" },
  }, true);
  assert.equal(repair.filled, 1);
  assert.equal((await previewRef.get()).data().previewVersion, undefined);
  const oldPreview = { ...partial, requestId: otherId };
  assert.equal((await call({ ...oldPreview, reason: "context" }, other)).error.status, "NOT_FOUND");
  assert.deepEqual((await call({ ...oldPreview, reason: "source" }, other)).result, { accepted: true });
  assert.equal((await call({ ...input, storyId: previewId, reason: "context" }, other)).error.status, "NOT_FOUND");
  await secondary.remove();
  await db.doc("stories/" + previewId).update({ previewVersion: "replacement", overview: "교체된 개요" });
  assert.equal((await call({ ...partial, reason: "context" })).error.status, "NOT_FOUND");
  await owned.child("review/previewVersion").set("replacement");
  assert.equal((await call(partial)).error.status, "NOT_FOUND");
  const records = (await flags.where("storyId", "==", previewId).get()).docs.map(d => d.data());
  assert.equal(records.filter(r => r.opening === "먼저 도착한 해석").length, 1);
  assert.equal(records.some(r => "ownerUid" in r || "userId" in r), false);
  const flaggedLine = records.find(r => r.stage === "preview" && r.line === 0).output;
  assert.deepEqual(flaggedLine, { translations: [{ index: 0, translation: "해당 번역" }],
    sections: [{ index: 0, note: "첫 문단" }], explanations: [{ index: 0, note: "첫 풀이" }] });
  assert.equal(records.find(r => r.reason === "source").output.overview, "검토할 개요");
  assert.doesNotMatch(JSON.stringify(records), /private text|교체된 개요|나중에 추가한 번역/);
  await db.doc("stories/" + previewId).delete();
  await owned.remove();
  await claim.delete();
  await doc.ref.update({ expiresAt: new Date(0) });
  await cleanExpiredServerData.run({});
  assert.equal((await doc.ref.get()).exists, false);
  assert.equal((await flags.where("storyId", "==", previewId).get()).size, 5);
  assert.equal((await story.get()).data().userId, "bot");
  await Promise.all([story.delete(), track.delete()]);
});

test("overlapping insight jobs share a reply, recover failed leases and expire privately", { timeout: 60_000 }, async t => {
  assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? "", /^(?:127\.0\.0\.1|localhost|0\.0\.0\.0):8080$/);
  const { shareInsight, insightRequestKey } = require(
    "../../apps/functions/lib/apps/functions/src/domains/notification/flows/retrieveTrackNoti/shareInsight"
  );
  const { cleanExpiredServerData } = require("../../apps/functions/lib/apps/functions/src/domains/maintenance/scheduled");
  const env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
  });
  const app = initializeApp({ projectId, databaseURL });
  t.after(async () => {
    await env.cleanup();
    await deleteApp(app);
  });
  const db = getFirestore(app);
  const uid = "notification-owner";
  const song = { title: "Walk", artist: "Demo", durationInSeconds: 60, language: "ko" };
  const ref = db.collection("notificationJobs").doc(insightRequestKey(uid, song));
  const answer = message => ({ success: true, data: { trackId: "fixture", message } });
  const first = answer("first");
  const second = answer("second");
  const call = fn => shareInsight(db, uid, song, fn);
  const noCall = async () => assert.fail("Repeated model invocation");
  let generated = 0;
  const generate = async () => {
    generated++;
    await delay(600);
    return first;
  };
  const replies = await Promise.all([call(generate), call(generate), call(generate)]);
  assert.deepEqual(replies, [first, first, first]);
  assert.equal(generated, 1);
  assert.deepEqual(await call(noCall), first);
  const saved = (await ref.get()).data();
  assert.deepEqual(Object.keys(saved).sort(), ["attempt", "expiresAt", "result"]);
  assert.ok(saved.expiresAt.toMillis() <= Date.now() + 10_000);
  const own = env.authenticatedContext(uid).firestore().doc(ref.path);
  await assertFails(own.get());
  await assertFails(own.set({ result: second }));
  await assertFails(env.authenticatedContext("someone-else").firestore().doc(ref.path).get());
  assert.deepEqual(await shareInsight(db, "other", song, async () => second), second);

  await ref.update({ expiresAt: new Date(0) });
  await assert.rejects(call(async () => { throw new Error("transient"); }), /transient/);
  assert.equal((await ref.get()).exists, false);
  const failed = { success: false, error: "AI_GENERATION_FAILED" };
  assert.deepEqual(await call(async () => failed), failed);
  assert.equal((await ref.get()).exists, false);

  // A stalled worker must not overwrite its successor, even if it finishes later.
  const old = await call(async () => {
    await ref.update({ expiresAt: new Date(0) });
    assert.deepEqual(await call(async () => second), second);
    return first;
  });
  assert.deepEqual(old, first);
  assert.deepEqual(await call(noCall), second);
  await cleanExpiredServerData.run({});
  assert.equal((await ref.get()).exists, true);
  await ref.update({ expiresAt: new Date(0) });
  await cleanExpiredServerData.run({});
  assert.equal((await ref.get()).exists, false);
});

test("different providers racing on a new recording share one private key and public track", { timeout: 40_000 }, async t => {
  assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? "", /^(?:127\.0\.0\.1|localhost|0\.0\.0\.0):8080$/);
  const base = "../../apps/functions/lib/apps/functions/src/shared/tools/";
  const { createTrackDoc } = require(base + "createTrackDoc");
  const { recordingRef, indexedRecording } = require(base + "recordingIndex");
  const env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
  });
  const app = initializeApp({ projectId, databaseURL });
  t.after(async () => { await env.cleanup(); await deleteApp(app); });
  const db = getFirestore(app);
  const input = { title: "Home Again", artist: "Test band", durationInSeconds: 88 };
  const variant = { title: "HOME  AGAIN", artist: "Test Band", durationInSeconds: 89 };
  const track = {
    title: input.title, artists: [input.artist], durationInSeconds: 88, album: null, albumArt: "",
    createdAt: "2026-01-01", publishedAt: null, stats: { viewCount: 0, favoriteCount: 0 }, storyCount: 0,
    lyrics: { lrclib: [{ start: 0, end: 88, text: "예시" }] },
  };
  const other = { ...track, title: variant.title, durationInSeconds: 89 };
  const [a, b] = await Promise.all([
    createTrackDoc("test-catalog", track),
    createTrackDoc("lrclib-test", other),
  ]);
  assert.deepEqual(a, b);
  for (const name of ["tracks", "trackSummaries"]) {
    const docs = await db.getAll(db.doc(name + "/test-catalog"), db.doc(name + "/lrclib-test"));
    assert.deepEqual(docs.filter(d => d.exists).map(d => d.id), [a.id]);
  }
  assert.equal((await indexedRecording(variant)).id, a.id);
  assert.equal((await indexedRecording(input)).id, a.id);
  assert.equal(await indexedRecording({ ...input, durationInSeconds: 92 }), null);
  const ref = recordingRef(input);
  const client = env.authenticatedContext("signed-in").firestore().doc(ref.path);
  await assertFails(client.get());
  await assertFails(client.set({ s88: "replacement" }));
  const { findRecording } = require(base + "resolveTrack");
  const legacy = { ...track, title: "First press", durationInSeconds: 107 };
  await db.doc("tracks/existing-release").set(legacy);
  assert.equal((await findRecording({
    title: "FIRST PRESS", artist: input.artist, durationInSeconds: 106,
  })).id, "existing-release");
  const alias = { ...legacy, title: "REPRINT", artists: ["OLD LABEL"], durationInSeconds: 101 };
  await db.doc("tracks/old-label").set(alias);
  // The summary trigger runs independently. Use a differently keyed projection to
  // exercise the composite query on a stable, missing source, without racing it.
  await db.doc("trackSummaries/only-summary").set({ ...alias, artists: ["Old Label"], title: "Reprint" });
  assert.equal(await findRecording({ title: "Reprint", artist: "Old Label", durationInSeconds: 101 }), null);
  await createTrackDoc("test-long", { ...track, durationInSeconds: 115 });
  assert.equal((await indexedRecording(input)).id, a.id);
  assert.equal((await indexedRecording({ ...variant, durationInSeconds: 116 })).id, "test-long");

  // Two listeners arrive while the exact provider ID still points at an
  // empty legacy body. Never replace that public document in place.
  const recovered = { ...track, title: "New timeline" };
  const source = db.doc("tracks/empty-timeline");
  const original = { ...recovered, lyrics: {}, storyCount: 3 };
  await source.set(original);
  const query = { ...input, title: recovered.title };
  await recordingRef(query).set({ s88: source.id });
  assert.equal(await findRecording(query), null);
  const [first, second] = await Promise.all([
    createTrackDoc(source.id, recovered), createTrackDoc(source.id, recovered),
  ]);
  assert.match(first.id, /^timed-[a-f0-9]{64}$/u);
  assert.deepEqual(first, second);
  assert.deepEqual((await source.get()).data(), original);
  assert.equal((await indexedRecording(query)).id, first.id);
  assert.equal((await findRecording(query)).id, first.id);
  assert.equal((await db.doc("trackSummaries/" + first.id).get()).data().lineCount, 1);
});

test("three simultaneous visitors reserve a single private opening, even across failures and timeouts",
  { timeout: 60_000 }, async t => {
    assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? "", /^(?:127\.0\.0\.1|localhost|0\.0\.0\.0):8080$/);
    assert.match(process.env.FIREBASE_DATABASE_EMULATOR_HOST ?? "", /^(?:127\.0\.0\.1|localhost|0\.0\.0\.0):9000$/);
    const base = "../../apps/functions/lib/apps/functions/src/";
    const path = base + "domains/story/triggers/onStoryRequestCreate/";
    const { documentKey } = require(base + "shared/http/callable");
    const { startOpening } = require(path + "opening");
    const { claimPendingRequest, publishFinished } = require(path + "utils");
    const { StoryRequestSchema } = require("../../apps/functions/lib/packages/schemas/src/rtdb");
    const env = await initializeTestEnvironment({
      projectId,
      firestore: { rules: readFileSync("firestore.rules", "utf8") },
    });
    const app = initializeApp({ projectId, databaseURL });
    t.after(async () => { await env.cleanup(); await deleteApp(app); });
    const db = getFirestore(app);
    const realtime = getDatabase(app);
    const trackId = "opening-fixture";
    const track = {
      title: "창가", artists: ["예시"], durationInSeconds: 10, album: null, albumArt: "",
      createdAt: "2026-01-01", publishedAt: null, stats: { viewCount: 0, favoriteCount: 0 }, storyCount: 0,
      lyrics: { lrclib: [{ start: 0, end: 10, text: "가상의 노랫말" }] },
    };
    const storyId = documentKey(trackId, "ko", "bot");
    const marker = db.doc("storyOpeningClaims/" + storyId);
    await db.doc("tracks/" + trackId).set(track);
    const req = async (ownerUid, id = trackId, language = "ko") => {
      const ref = realtime.ref("mockOpenings/" + ownerUid);
      const data = { ownerUid, attempt: "attempt-" + ownerUid, trackId: id, language };
      await ref.set({ ...data, status: "PENDING", updatedAt: new Date().toISOString() });
      return { ...data, ref };
    };
    const records = await Promise.all(["a", "b", "c"].map(id => req(id)));
    let calls = 0;
    const sentence = "유리창 너머로 사라진 계절을 그리워해요.";
    const generate = async () => { calls++; await delay(20); return sentence; };
    const outcomes = await Promise.all(records.map(record => startOpening(record, generate, 15_000)));
    assert.deepEqual(outcomes, ["queued", "queued", "queued"]);
    assert.equal(calls, 1);
    for (const record of records) {
      const individual = (await record.ref.get()).val();
      assert.equal(individual.ownerUid, record.ownerUid);
      assert.equal(individual.overview, sentence);
    }
    const winner = records[0];
    const worker = { ...winner, worker: "unique" };
    await claimPendingRequest(worker, Date.now());
    const showing = StoryRequestSchema.parse((await winner.ref.get()).val());
    assert.equal(showing.status, "IN_PROGRESS");
    assert.equal(showing.overview, sentence);
    assert.equal(showing.storyId, storyId);
    assert.equal(showing.readyFields, undefined);
    assert.equal((await db.doc("stories/" + storyId).get()).exists, false);
    assert.deepEqual(Object.keys((await marker.get()).data()), ["createdAt"]);
    const client = env.authenticatedContext(winner.ownerUid).firestore().doc(marker.path);
    await assertFails(client.get());
    await assertFails(client.delete());
    await publishFinished(worker, { storyId });
    assert.equal((await winner.ref.get()).val().overview, undefined);
    assert.equal(await startOpening(await req("retry"), generate), "skipped");
    assert.equal(calls, 1);

    // Simulate separate server instances without the in-process map.
    const modulePath = require.resolve(path + "opening");
    delete require.cache[modulePath];
    const otherInstance = require(modulePath);
    await db.doc("tracks/other-instance").set(track);
    const left = await req("first-instance", "other-instance");
    const right = await req("second-instance", "other-instance");
    let acrossInstances = 0;
    const count = async () => { acrossInstances++; return sentence; };
    const split = await Promise.all([
      startOpening(left, count, 15_000), otherInstance.startOpening(right, count, 15_000),
    ]);
    assert.equal(acrossInstances, 1);
    assert.deepEqual(split.sort(), ["queued", "skipped"]);

    // A shared historical story may have a random document ID.
    await db.doc("stories/legacy-opening").set({ trackId, language: "en", userId: "bot" });
    assert.equal(await startOpening(await req("legacy", trackId, "en"), generate), "skipped");
    assert.equal(await startOpening(await req("missing", "never-stored"), generate), "skipped");
    assert.equal(calls, 1);

    await db.doc("tracks/slow-opening").set(track);
    const slow = await req("slow", "slow-opening");
    const blocked = async (_, signal) => {
      calls++;
      await new Promise(resolve => signal.addEventListener("abort", resolve, { once: true }));
      return sentence;
    };
    assert.equal(await startOpening(slow, blocked, 1000), "timeout");
    assert.equal(await startOpening(slow, generate), "skipped");
    assert.equal((await slow.ref.get()).val().overview, undefined);
    assert.equal(calls, 2);
    await db.doc("tracks/failed-opening").set(track);
    const failed = await req("failed", "failed-opening");
    assert.equal(await startOpening(failed, async () => { calls++; throw new Error("fixture"); }), "failed");
    assert.equal(await startOpening(failed, generate), "skipped");
    assert.equal(calls, 3);
    assert.equal((await failed.ref.get()).val().status, "PENDING");

    // A finished translation must release the app subscription immediately, even
    // when the lightweight request is still waiting for its first byte.
    await db.doc("tracks/fast-main").set(track);
    const fast = await req("main", "fast-main");
    const early = await startOpening(fast, async (_, signal) => {
      const aborted = new Promise(resolve => signal.addEventListener("abort", resolve, { once: true }));
      await fast.ref.update({ status: "IN_PROGRESS", worker: "quick", readyFields: { lyricTranslations: true } });
      await aborted;
      return sentence;
    });
    assert.equal(early, "superseded");
    assert.equal((await fast.ref.get()).val().overview, undefined);

    await db.doc("tracks/shared-opening").set(track);
    const first = await req("leader", "shared-opening");
    const second = await req("follower", "shared-opening");
    const gate = Promise.withResolvers();
    let sharing = 0;
    const sameGeneration = async (_, signal) => {
      sharing++;
      await first.ref.update({ status: "IN_PROGRESS", worker: "early", readyFields: { overview: true } });
      await gate.promise;
      signal.throwIfAborted();
      return sentence;
    };
    const leader = startOpening(first, sameGeneration);
    const follower = startOpening(second, sameGeneration);
    assert.equal(await leader, "superseded");
    gate.resolve();
    assert.equal(await follower, "queued");
    assert.equal(sharing, 1);
    assert.equal((await second.ref.get()).val().overview, sentence);
  });

test("manual versions stay separate from automatic lookup and survive a second selection", async t => {
  const admin = require("firebase-admin");
  const defaultApp = admin.initializeApp({ projectId, databaseURL });
  t.after(() => defaultApp.delete());
  const { createSelectedTrack } = require("../../apps/functions/lib/apps/functions/src/shared/tools/createTrackDoc");
  const { findRecording } = require("../../apps/functions/lib/apps/functions/src/shared/tools/resolveTrack");
  const db = defaultApp.firestore();
  const title = "두 가지 리듬";
  const artist = "짧은 산책";
  const base = { title, artists: [artist], album: "첫 앨범", albumArt: "", durationInSeconds: 132, publishedAt: null,
    createdAt: new Date().toISOString(), storyCount: 0, stats: { viewCount: 0, favoriteCount: 0 } };
  const record = { ...base, lyrics: { lrclib: [{ start: 1, end: 3, text: "첫 가사" }] } };
  const second = { ...base, album: "둘째 앨범", lyrics: { lrclib: [{ start: 3, end: 5, text: "둘째 가사" }] } };
  const [first, selected, alsoSelected] = await Promise.all([
    createSelectedTrack(555, "b".repeat(64), record),
    createSelectedTrack(556, "d".repeat(64), second),
    createSelectedTrack(556, "d".repeat(64), second),
  ]);
  assert.notEqual(first.id, selected.id);
  assert.equal(selected.id, alsoSelected.id);
  assert.equal(selected.data.album, "둘째 앨범");
  assert.equal(selected.data.lyrics.lrclib[0].start, 3);
  assert.equal(await findRecording({ title, artist, durationInSeconds: 132 }), null);
  const summary = (await db.doc("trackSummaries/" + selected.id).get()).data();
  assert.equal("lyrics" in summary, false);
  assert.ok(summary.searchTerms.includes("=두가지리듬짧은산책"));
  const user = await anonUser();
  const { result } = await invoke("searchCatalog", { query: artist + " " + title, catalogOnly: true }, user);
  assert.deepEqual(result.items.map(i => i.trackId).sort(), [selected.id, first.id].sort());
  assert.equal(result.items.find(i => i.trackId === first.id).firstLineAt, 1);
  assert.equal(result.items.find(i => i.trackId === selected.id).firstLineAt, 3);
  assert.equal(result.items[0].lineCount, 1);
  const joined = await invoke("searchCatalog", { query: "짧은산책두가지리듬", catalogOnly: true }, user);
  assert.deepEqual(joined.result.items.map(i => i.trackId).sort(), [selected.id, first.id].sort());
});

test("stalled attempts recover only a committed receipt, leave active work alone and close once",
  { timeout: 30_000 }, async t => {
    assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? "", /^(?:127\.0\.0\.1|localhost|0\.0\.0\.0):8080$/);
    assert.match(process.env.FIREBASE_DATABASE_EMULATOR_HOST ?? "", /^(?:127\.0\.0\.1|localhost|0\.0\.0\.0):9000$/);
    const app = initializeApp({ projectId, databaseURL });
    t.after(() => deleteApp(app));
    const { maintainStoryRequests } = require("../../apps/functions/lib/apps/functions/src/domains/maintenance/scheduled");
    const ref = getDatabase(app).ref("storyRequestsV2");
    const now = Date.now();
    const job = {
      queuedAt: now - 500_000, startedAt: now - 490_000, activeUntil: now - 10_000,
      updatedAt: new Date(now - 400_000).toISOString(), status: "IN_PROGRESS",
      ownerUid: "fixture-owner", worker: "fixture-worker",
    };
    const reserved = "ab615e55-0ee0-4192-931d-c3c7d50561d5";
    const done = { storyId: "fixture-existing", sectionNotesAttempt: reserved };
    await getFirestore(app).doc("storyCompletionReceipts/" + reserved).set(done);
    await ref.update({
      recovered: { ...job, attempt: reserved },
      interrupted: { ...job, attempt: "b1d0d2ea-439e-4a54-82ad-38c302c6c313" },
      fresh: { ...job, startedAt: now, activeUntil: now + 300_000, attempt: "98f3f321-ee17-45b4-abef-36db1bab2b45" },
    });
    await maintainStoryRequests.run({});
    const read = async name => (await ref.child(name).get()).val();
    const before = await read("recovered");
    assert.deepEqual(before, { ...done, ownerUid: job.ownerUid, updatedAt: before.updatedAt, status: "FINISHED" });
    const failed = await read("interrupted");
    assert.equal(failed.status, "FAILED");
    assert.equal(failed.errorCode, "AI_GENERATION_FAILED");
    assert.equal((await read("fresh")).status, "IN_PROGRESS");
    await maintainStoryRequests.run({});
    assert.deepEqual(await read("recovered"), before);
    assert.deepEqual(await read("interrupted"), failed);
  });
