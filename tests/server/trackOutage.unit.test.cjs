const assert = require("node:assert/strict");
const { test } = require("node:test");
process.env.FUNCTIONS_EMULATOR = "true";
// Exercise the non-demo provider path with a substituted fetch and no remote database.
process.env.GCLOUD_PROJECT = "fixture-lymo";
process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:1";
process.env.SPOTIFY_CLIENT_SECRET = "fixture";
const base = "../../apps/functions/lib/apps/functions/src/";
require(base + "config/firebase");
const { chooseDirectTrack } = require(base + "integrations/lrclib/tools/searchLRCLib");
const { retrieveTrack } = require(base + "domains/track/flows/retrieveTrack/flow");
const { resolveTrack } = require(base + "shared/tools/resolveTrack");
const db = require("firebase-admin").firestore();
const input = { title: "밤 산책 (feat. 아침)", artist: "Example", durationInSeconds: 205 };
const candidate = {
  name: input.title, artistName: "EXAMPLE", albumName: "연습장", duration: 206,
  syncedLyrics: "[00:01.40]가상의 첫 번째 줄\n[00:07.10]가상의 두 번째 줄",
};

function fakeStore(t) {
  const data = new Map();
  t.mock.method(db, "collection", name => ({
    doc: id => ({
      id, path: name + "/" + id,
      async get() { return { id, exists: data.has(this.path), data: () => data.get(this.path) }; },
      async set(value) { data.set(this.path, value); },
    }),
    where(field, op, value) {
      this.conditions ??= [];
      this.conditions.push([field, op, value]);
      return this;
    },
    limit(max) { this.max = max; return this; },
    startAfter(doc) { this.after = doc.id; return this; },
    select(...fields) {
      assert.ok(name === "tracks" || name === "trackSummaries");
      assert.deepEqual(fields, ["title", "artists", "durationInSeconds"]);
      this.fields = fields;
      return this;
    },
    async get() {
      function matches(value, key, op, v) {
        if (key.operator === "OR") return key.filters.some(f => matches(value, f.field, f.operator, f.value));
        if (key.field) return matches(value, key.field, key.operator, key.value);
        return op === "in" ? v.includes(value[key]) :
          op === "array-contains" ? value[key].includes(v) : op === "==" && value[key] === v;
      }
      const docs = Array.from(data.entries()).filter(([path, value]) => path.startsWith(name + "/") &&
        this.conditions.every(args => matches(value, ...args)));
      const start = this.after ? docs.findIndex(([path]) => path === name + "/" + this.after) + 1 : 0;
      return { docs: docs.slice(start, start + this.max).map(([path, value]) => ({
        id: path.split("/")[1],
        data: () => this.fields ? Object.fromEntries(this.fields.map(k => [k, value[k]])) : value,
      })) };
    },
  }));
  t.mock.method(db, "runTransaction", fn => fn({
    get: ref => ref.get(), set: (ref, value, opts) => data.set(ref.path,
      opts?.merge ? { ...data.get(ref.path), ...value } : value),
    create: (ref, value) => {
      assert.ok(!data.has(ref.path));
      data.set(ref.path, value);
    },
  }));
  return data;
}

test("direct matching needs complete title, recording, artist, bounded timing and usable text", () => {
  const wrong = [
    { name: "밤 산책" }, { name: "밤 산책 (feat. 저녁)" }, { name: input.title + " (Live)" },
    { artistName: "Example, Another" }, { artistName: "Exampl" }, { duration: 207.1 },
    { duration: 0 }, { syncedLyrics: null }, { syncedLyrics: "untimed" },
    { syncedLyrics: "[05:42.00]too late" }, { albumName: "x".repeat(501) },
  ].map(changes => ({ ...candidate, ...changes }));
  assert.equal(chooseDirectTrack(wrong, input), null);
  const match = chooseDirectTrack([...wrong, candidate], input);
  assert.match(match.id, /^lrclib-[a-f0-9]{64}$/);
  assert.equal(match.fields.title, candidate.name);
  assert.equal(match.fields.artists[0], candidate.artistName);
  assert.equal(match.lyrics.length, 2);
  assert.equal(match.fields.durationInSeconds, candidate.duration);
  assert.equal(match.lyrics.at(-1).end, candidate.duration);
  assert.equal(chooseDirectTrack([{ ...candidate, albumName: "null" }, candidate], input).fields.album, candidate.albumName);
  assert.equal(chooseDirectTrack([{ ...candidate, albumName: "null" }], input).fields.album, null);
  assert.equal(chooseDirectTrack([candidate], { ...input, artist: "EXAMPLE" }).id, match.id);
});

test("a symbol-only guest is checked before automatic matching or reusing a legacy cache row", async t => {
  const data = fakeStore(t);
  const { documentKey } = require(base + "shared/http/callable");
  const { getTrackDoc } = require(base + "shared/tools/getTrackDoc");
  const solo = { ...input, title: "Light", artist: "One" };
  for (const label of ["One & !!!", "One, +", "One (feat. !!!)", "One × ♡", "One feat. +"]) {
    const duet = { ...candidate, name: solo.title, artistName: label };
    assert.equal(chooseDirectTrack([duet], solo), null, label);
    assert.ok(chooseDirectTrack([duet], { ...solo, artist: label }), label);
    assert.equal(chooseDirectTrack([duet], { ...solo, artist: "One & ???" }), null, label);
  }
  const duet = { ...candidate, name: solo.title, artistName: "One & !!!" };
  const { id, fields, lyrics } = chooseDirectTrack([duet], { ...solo, artist: duet.artistName });
  data.set("tracks/" + id, { ...fields, stats: { viewCount: 0, favoriteCount: 0 }, storyCount: 0,
    createdAt: "2026-01-01", lyrics: { lrclib: lyrics } });
  data.set("retrieveTrackCaches/" + documentKey(solo.title, solo.artist, solo.durationInSeconds), { trackId: id });
  assert.equal((await getTrackDoc({ trackId: id })).id, id);
  assert.equal(await getTrackDoc(solo), null);
});

test("a one-second difference reuses a verified recording without contacting providers", async t => {
  const data = fakeStore(t);
  const never = t.mock.method(globalThis, "fetch", () => assert.fail("Unexpected external request"));
  const { id, fields, lyrics } = chooseDirectTrack([candidate], input);
  const summary = { ...fields, stats: { viewCount: 0, favoriteCount: 0 }, storyCount: 0, createdAt: "2026-01-01" };
  data.set("trackSummaries/" + id, summary);
  data.set("tracks/" + id, { ...summary, lyrics: { lrclib: lyrics } });
  assert.equal((await resolveTrack(input)).stored.id, id);
  assert.equal(never.mock.callCount(), 0);
});

test("denied catalog search falls back once, saves the returned data and serves the cache", async t => {
  const store = fakeStore(t);
  const calls = [];
  const api = t.mock.method(globalThis, "fetch", async url => {
    const { hostname } = new URL(url);
    calls.push(hostname);
    if (hostname === "accounts.spotify.com") return Response.json({ access_token: "fixture", expires_in: 3600 });
    if (hostname === "api.spotify.com") return new Response("Access denied", { status: 403 });
    if (hostname === "lrclib.net") return Response.json([candidate]);
    throw new Error("Unexpected provider");
  });
  const reply = await retrieveTrack(input);
  assert.equal(reply.success, true);
  assert.ok(store.has("trackSummaries/" + reply.data.id));
  assert.equal(reply.data.data.albumArt, "");
  assert.equal(reply.data.data.publishedAt, null);
  assert.equal(reply.data.data.lyrics.lrclib.length, 2);
  assert.equal(Boolean(require.cache[require.resolve("genkit")]), false, "no AI startup during track discovery");
  assert.deepEqual(await retrieveTrack(input), reply);
  assert.deepEqual(calls, ["accounts.spotify.com", "api.spotify.com", "lrclib.net"]);

  const { retrieveTrackNoti } = require(base + "domains/notification/flows/retrieveTrackNoti/flow");
  const other = { ...input, title: "Another song" };
  assert.deepEqual(await retrieveTrackNoti({ ...other, language: "ko" }), { success: true, data: null });
  assert.equal(api.mock.callCount(), 3, "no new background search during cooldown");
  const miss = await retrieveTrack(other);
  assert.equal(miss.error, "TRACK_LOOKUP_FAILED");
  assert.equal(calls.at(-1), "lrclib.net");
  assert.equal(api.mock.callCount(), 4);
  api.mock.mockImplementation(async () => new Response(null, { status: 503 }));
  assert.equal((await retrieveTrack(other)).error, "TRACK_LOOKUP_FAILED");
  assert.equal(Array.from(store.keys()).filter(k => k.startsWith("tracks/")).length, 1);
});

test("a provider title with canonical spacing and case reuses the published recording", async t => {
  const store = fakeStore(t);
  const canonical = { ...candidate, name: "Home Again" };
  const request = { ...input, title: "HOME   AGAIN" };
  const { fields, lyrics } = chooseDirectTrack([canonical], request);
  const summary = { ...fields, stats: { viewCount: 8, favoriteCount: 2 }, storyCount: 3, createdAt: "2026-01-01" };
  store.set("trackSummaries/existing", summary);
  store.set("tracks/existing", { ...summary, lyrics: { lrclib: lyrics } });
  t.mock.method(globalThis, "fetch", async url => {
    if (new URL(url).hostname === "lrclib.net") return Response.json([canonical]);
    return new Response(null, { status: 403 });
  });
  const reply = await retrieveTrack(request);
  assert.equal(reply.data.id, "existing");
  assert.equal(reply.data.data.stats.favoriteCount, 2);
  assert.equal(reply.data.data.storyCount, 3);
  assert.deepEqual(await retrieveTrack(request), reply);
  assert.equal(Array.from(store.keys()).filter(k => k.startsWith("tracks/")).length, 1);
});

test("one retry for a temporary lyrics failure and no retry on a normal miss or a 429", async t => {
  const { searchDirectTrack } = require(base + "integrations/lrclib/tools/searchLRCLib");
  let status = 503;
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    if (status === 200) return Response.json([candidate]);
    const response = new Response(null, { status });
    status = 200;
    return response;
  });
  assert.equal((await searchDirectTrack(input)).fields.title, candidate.name);
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal(await searchDirectTrack({ ...input, title: "missing" }), null);
  assert.equal(fetch.mock.callCount(), 3);
  status = 429;
  let time = 10_000;
  t.mock.method(Date, "now", () => time);
  await assert.rejects(searchDirectTrack(input), /429/);
  assert.equal(fetch.mock.callCount(), 4);
  time += 59_999;
  await assert.rejects(searchDirectTrack(input), /429/);
  assert.equal(fetch.mock.callCount(), 4);
  time += 1;
  assert.ok(await searchDirectTrack(input));
  assert.equal(fetch.mock.callCount(), 5);
});

test("concurrent catalog rejections keep the longest requested cooldown", async t => {
  const path = require.resolve(base + "integrations/spotify/client");
  const saved = require.cache[path];
  delete require.cache[path];
  const { searchTracks } = require(path);
  t.after(() => { require.cache[path] = saved; });
  let time = 0;
  t.mock.method(Date, "now", () => time);
  let calls = 0;
  t.mock.method(globalThis, "fetch", async url => {
    if (new URL(url).hostname === "accounts.spotify.com") return Response.json({ access_token: "fixture", expires_in: 3600 });
    calls += 1;
    if (calls > 2) return Response.json({ tracks: { items: [] } });
    return new Response(null, { status: 429, headers: { "retry-after": calls === 1 ? "120" : "10" } });
  });
  const responses = await Promise.allSettled([searchTracks("one"), searchTracks("two")]);
  assert.deepEqual(responses.map(r => r.reason.status), [429, 429]);
  time = 11_000;
  await assert.rejects(searchTracks("three"), e => e.status === 0);
  assert.equal(calls, 2);
  time = 120_000;
  assert.deepEqual(await searchTracks("four"), []);
  assert.equal(calls, 3);
});

test("a common legacy title finds the matching artist beyond the first twelve results", async t => {
  const data = fakeStore(t);
  const query = { ...input, title: "A common title" };
  const { fields, lyrics } = chooseDirectTrack([{ ...candidate, name: query.title, artistName: query.artist }], query);
  const summary = { ...fields, stats: { viewCount: 50, favoriteCount: 3 }, storyCount: 1, createdAt: "2026-01-01" };
  for (let i = 0; i < 14; i++) {
    const other = { ...summary, artists: ["Different " + i] };
    data.set("trackSummaries/other-" + i, other);
    data.set("tracks/other-" + i, { ...other, lyrics: { lrclib: lyrics } });
  }
  data.set("trackSummaries/saved", summary);
  data.set("tracks/saved", { ...summary, lyrics: { lrclib: lyrics } });
  const never = t.mock.method(globalThis, "fetch", () => assert.fail("No external call"));
  assert.equal((await resolveTrack(query)).stored.id, "saved");
  assert.equal(never.mock.callCount(), 0);
});

const { createTrackDoc } = require(base + "shared/tools/createTrackDoc");
const { indexedRecording } = require(base + "shared/tools/recordingIndex");
function recording(durationInSeconds, artists = ["Choir"]) {
  return {
    title: "Room", artists, durationInSeconds, album: null, albumArt: "",
    publishedAt: null, createdAt: "2026-01-01", storyCount: 1, stats: { viewCount: 2, favoriteCount: 1 },
    lyrics: { lrclib: [{ start: 0, end: durationInSeconds, text: "예시" }] },
  };
}

test("automatic lookup rejects unusable legacy timelines on the cache, index and source paths", async t => {
  const data = fakeStore(t);
  const { getTrackDoc } = require(base + "shared/tools/getTrackDoc");
  const { findRecording } = require(base + "shared/tools/resolveTrack");
  const { documentKey } = require(base + "shared/http/callable");
  const query = { title: "Room", artist: "Choir", durationInSeconds: 200 };
  const cache = "retrieveTrackCaches/" + documentKey("Room", "Choir", 200);
  await createTrackDoc("old", recording(200));
  data.set(cache, { ...query, trackId: "old" });
  const line = { text: "가상 문장", start: 0, end: 2 };
  for (const lyrics of [
    {}, { lrclib: [] }, { lrclib: [{ ...line, text: "   " }] },
    { lrclib: [{ ...line, start: -1 }] }, { lrclib: [{ ...line, end: 0 }] },
    { none: [{ ...line, end: 201 }] }, { lrclib: [line, { ...line, start: 1, end: 4 }] },
    { lrclib: [{ ...line, text: "x".repeat(18001) }] },
    { lrclib: Array.from({ length: 301 }, (_, i) => ({ ...line, start: i / 2, end: (i + 1) / 2 })) },
  ]) {
    data.set("tracks/old", { ...recording(200), lyrics });
    assert.equal(await getTrackDoc(query), null);
    assert.equal(await indexedRecording(query), null);
    assert.equal(await findRecording(query), null);
    assert.ok(await getTrackDoc({ trackId: "old" }), "the explicit link survives");
  }
  data.set("tracks/old", { ...recording(200), lyrics: { lrclib: [], none: [line] } });
  assert.equal((await findRecording(query)).id, "old", "legacy timed provider is still supported");
  assert.equal((await getTrackDoc(query)).id, "old");
});

test("an old provider ID cannot replace newly found timing with its empty body or a concert", async t => {
  const data = fakeStore(t);
  const spotify = require(base + "integrations/spotify/client");
  const { getTrackDoc } = require(base + "shared/tools/getTrackDoc");
  t.mock.method(spotify, "searchTracks", async () => [{
    id: "release", name: "Room", duration_ms: 200000, artists: [{ name: "Choir" }],
    album: { name: "Fixture", images: [] },
  }]);
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json([
    { ...candidate, name: "Room", artistName: "Choir", duration: 200 },
  ]));
  const query = { title: "Room", artist: "Choir", durationInSeconds: 200 };
  for (const old of [{ ...recording(200), lyrics: {} }, { ...recording(200), title: "Room (Live)" }]) {
    data.clear();
    data.set("tracks/release", old);
    data.set("trackSummaries/release", { title: old.title, favoriteCount: 19 });
    const reply = await retrieveTrack(query);
    assert.equal(reply.success, true);
    assert.match(reply.data.id, /^timed-[a-f0-9]{64}$/u);
    assert.equal(reply.data.data.lyrics.lrclib.length, 2);
    assert.equal((await getTrackDoc({ trackId: "release" })).data.title, old.title);
    assert.equal(data.get("tracks/release"), old);
    assert.equal(data.get("trackSummaries/release").favoriteCount, 19);
    assert.equal((await indexedRecording(query)).id, reply.data.id);
    assert.deepEqual(await retrieveTrack(query), reply);
  }
  assert.equal(fetch.mock.callCount(), 2);
});

test("an English edition must still pass the language check after it has been indexed", async t => {
  const data = fakeStore(t);
  const { getTrackDoc } = require(base + "shared/tools/getTrackDoc");
  const { documentKey } = require(base + "shared/http/callable");
  const title = "방 (Eng. Ver.)";
  const query = { title, artist: "Choir", durationInSeconds: 200 };
  const track = { ...recording(200), title, lyrics: { lrclib: [{ start: 1, end: 10, text: "Test verse" }] } };
  await createTrackDoc("english", track);
  data.set("retrieveTrackCaches/" + documentKey(title, "Choir", 200), { ...query, trackId: "english" });
  assert.equal((await getTrackDoc(query)).id, "english");
  data.set("tracks/english", { ...track, lyrics: { lrclib: [{ start: 1, end: 10, text: "한글".repeat(40) }] } });
  assert.equal(await getTrackDoc(query), null);
  assert.equal(await indexedRecording(query), null);
  assert.ok(await getTrackDoc({ trackId: "english" }));
});

test("trusted catalog length corrects an imprecise player before any new lyrics request", async t => {
  const data = fakeStore(t);
  await createTrackDoc("lrclib-first", recording(200));
  const spotify = require(base + "integrations/spotify/client");
  t.mock.method(spotify, "searchTracks", async () => [{
    id: "catalog-second", name: "Room", duration_ms: 200000,
    album: { name: "Fixture", images: [] }, artists: [{ name: "Choir" }],
  }]);
  const never = t.mock.method(globalThis, "fetch", () => assert.fail("Unexpected external request"));
  const reply = await retrieveTrack({ title: "Room", artist: "Choir", durationInSeconds: 203 });
  assert.equal(reply.data.id, "lrclib-first");
  assert.equal(data.has("tracks/catalog-second"), false);
  assert.equal(never.mock.callCount(), 0);
  spotify.searchTracks.mock.mockImplementation(async () => assert.fail("Confirmed duration should use cache"));
  const replay = await retrieveTrack({ title: "Room", artist: "Choir", durationInSeconds: 203 });
  assert.deepEqual(replay, reply);
  assert.equal(spotify.searchTracks.mock.callCount(), 1);
  assert.equal(never.mock.callCount(), 0);
});

test("equivalent artist separators use the same recording, but an equal-distance tie stays unresolved", async t => {
  const data = fakeStore(t);
  await createTrackDoc("lrclib-first", recording(200, ["Alpha & Beta"]));
  const hit = await createTrackDoc("catalog-second", recording(200, ["Alpha", "Beta"]));
  assert.equal(hit.id, "lrclib-first");
  assert.equal(data.has("tracks/catalog-second"), false);
  await createTrackDoc("longer", recording(204, ["Alpha", "Beta"]));
  const query = { title: "Room", artist: "Alpha, Beta", durationInSeconds: 202 };
  assert.equal((await indexedRecording(query)).kind, "tie");
  assert.equal((await indexedRecording({ ...query, durationInSeconds: 203 })).id, "longer");
});

test("an invalid legacy body does not stop a fresh search", async t => {
  const data = fakeStore(t);
  data.set("trackSummaries/broken", recording(200));
  data.set("tracks/broken", { ...recording(200), lyrics: null });
  const spotify = require(base + "integrations/spotify/client");
  const provider = t.mock.method(globalThis, "fetch", url => {
    assert.equal(new URL(url).hostname, "lrclib.net");
    return Response.json([]);
  });
  const call = t.mock.method(spotify, "searchTracks", async () => []);
  const reply = await retrieveTrack({ title: "Room", artist: "Choir", durationInSeconds: 200 });
  assert.equal(reply.error, "EXTERNAL_TRACK_NOT_FOUND");
  assert.equal(call.mock.callCount(), 1);
  assert.equal(provider.mock.callCount(), 1);
});

test("the order of catalog artist arrays and joined credit labels never splits the recording", async t => {
  const store = fakeStore(t);
  for (const first of [true, false]) {
    store.clear();
    const a = recording(200, ["Alpha x Beta"]), b = recording(200, ["Alpha", "Beta"]);
    await createTrackDoc("one", first ? a : b);
    const saved = await createTrackDoc("two", first ? b : a);
    assert.equal(saved.id, "one");
    assert.equal(store.has("tracks/two"), false);
  }
});

test("a tie stays unresolved even when a case-sensitive title query would select a single title", async t => {
  fakeStore(t);
  const { findRecording } = require(base + "shared/tools/resolveTrack");
  await createTrackDoc("one", recording(200));
  await createTrackDoc("two", { ...recording(204), title: "ROOM" });
  assert.equal(await findRecording({ title: "Room", artist: "Choir", durationInSeconds: 202 }), null);
});

test("two recordings with reversed roles remain independently discoverable at the same second", async t => {
  fakeStore(t);
  const { findRecording } = require(base + "shared/tools/resolveTrack");
  for (const [lead, guest] of [["Red", "Blue"], ["Blue", "Red"]]) {
    await createTrackDoc(lead, { ...recording(200, [lead]), title: "Room (feat. " + guest + ")" });
  }
  for (const [lead, guest] of [["Red", "Blue"], ["Blue", "Red"]]) {
    const found = await findRecording({
      title: ("Room (feat. " + guest + ")").toUpperCase(), artist: lead.toUpperCase(), durationInSeconds: 201,
    });
    assert.equal(found.id, lead);
  }
});

test("punctuation in a single official name does not turn it into a group", async t => {
  fakeStore(t);
  const { findRecording } = require(base + "shared/tools/resolveTrack");
  await createTrackDoc("one", recording(200, ["Morning, The Cloud"]));
  const query = { title: "Room", artist: "Morning The Cloud", durationInSeconds: 200 };
  assert.equal((await findRecording(query)).id, "one");
  assert.equal(await findRecording({ ...query, artist: "Morning", title: "Room (feat. The Cloud)" }), null);
});

test("a legacy recording that scores above an index tie still wins", async t => {
  const data = fakeStore(t);
  const { findRecording } = require(base + "shared/tools/resolveTrack");
  await createTrackDoc("short", { ...recording(200, ["CHOIR"]), title: "ROOM" });
  await createTrackDoc("long", { ...recording(204, ["CHOIR"]), title: "ROOM" });
  data.set("tracks/legacy", recording(202));
  data.set("trackSummaries/legacy", recording(202));
  const result = await findRecording({ title: "Room", artist: "Choir", durationInSeconds: 202 });
  assert.equal(result.id, "legacy");
});

test("an explicit feat can move between artist and title without duplicating the track", async t => {
  const data = fakeStore(t);
  const inArtist = recording(200, ["Alpha feat. Beta"]);
  const inTitle = { ...recording(200, ["Alpha"]), title: "Room (feat. Beta)" };
  for (const first of [true, false]) {
    data.clear();
    await createTrackDoc("first", first ? inArtist : inTitle);
    const next = await createTrackDoc("second", first ? inTitle : inArtist);
    assert.equal(next.id, "first");
    assert.equal(data.has("tracks/second"), false);
  }
});

test("legacy artist and title pages resolve an index tie by the closest valid recording", async t => {
  const data = fakeStore(t);
  const { findRecording } = require(base + "shared/tools/resolveTrack");
  await createTrackDoc("short", recording(200));
  await createTrackDoc("long", recording(204));
  for (const [id, title, seconds] of [["closer", "Room", 201], ["best", "ROOM", 202]]) {
    const track = { ...recording(seconds), title };
    data.set("tracks/" + id, track);
    data.set("trackSummaries/" + id, track);
  }
  const query = { title: "Room", artist: "Choir", durationInSeconds: 202 };
  assert.equal((await findRecording(query)).id, "best");
  assert.equal((await findRecording({ ...query, durationInSeconds: 201 })).id, "closer");
});

test("a crowded private index cannot trigger more track queries", async t => {
  const data = fakeStore(t);
  const { findRecording } = require(base + "shared/tools/resolveTrack");
  const { recordingRef } = require(base + "shared/tools/recordingIndex");
  const query = { title: "Room", artist: "Choir", durationInSeconds: 202 };
  data.set(recordingRef(query).path, Object.fromEntries(
    Array.from({ length: 13 }, (_, i) => ["s202_" + i, "id" + i])
  ));
  const before = db.collection.mock.callCount();
  assert.equal(await findRecording(query), null);
  assert.equal(db.collection.mock.callCount() - before, 1);
});

test("joined and featured credit labels identify one recording whichever provider writes first", async t => {
  const data = fakeStore(t);
  for (const [first, second] of [["Alpha x Beta", "Alpha feat. Beta"], ["Alpha feat. Beta", "Alpha x Beta"]]) {
    data.clear();
    await createTrackDoc("original", recording(200, [first]));
    assert.equal((await createTrackDoc("other", recording(200, [second]))).id, "original");
    assert.equal(data.has("tracks/other"), false);
  }
});

test("a stale legacy summary cannot outrank a closer confirmed recording", async t => {
  const data = fakeStore(t);
  const { findRecording } = require(base + "shared/tools/resolveTrack");
  const query = { title: "Room", artist: "Choir", durationInSeconds: 200 };
  await createTrackDoc("indexed", recording(201));
  data.set("trackSummaries/legacy", recording(200));
  assert.equal((await findRecording(query)).id, "indexed");
  data.set("tracks/legacy", recording(202));
  assert.equal((await findRecording(query)).id, "indexed");
  data.set("tracks/legacy", recording(201));
  assert.equal(await findRecording(query), null);
  data.set("tracks/legacy", recording(200));
  assert.equal((await findRecording(query)).id, "legacy");
});

test("a joined credit can move to the guest part of a title in either insertion order", async t => {
  const data = fakeStore(t);
  const joined = recording(200, ["Alpha x Beta"]);
  const guest = { ...recording(200, ["Alpha"]), title: "Room (feat. Beta)" };
  for (const first of [true, false]) {
    data.clear();
    await createTrackDoc("first", first ? joined : guest);
    const saved = await createTrackDoc("second", first ? guest : joined);
    assert.equal(saved.id, "first");
    assert.equal(data.has("tracks/second"), false);
  }
});

test("legacy lookup projects source fields so an understated summary cannot hide the closest track", async t => {
  const data = fakeStore(t);
  const { findRecording } = require(base + "shared/tools/resolveTrack");
  await createTrackDoc("short", recording(200));
  await createTrackDoc("long", recording(204));
  data.set("trackSummaries/middle", recording(201));
  data.set("tracks/middle", recording(201));
  data.set("trackSummaries/best", recording(200));
  data.set("tracks/best", recording(202));
  assert.equal((await findRecording({ title: "Room", artist: "Choir", durationInSeconds: 202 })).id, "best");
});

test("an X next to a comma or ampersand in a single official name never implies a guest credit", () => {
  const { recordingScorer } = require(base + "shared/tools/recordingIndex");
  for (const [name, artist, guest] of [
    ["Morning, X Cloud", "Morning", "X Cloud"], ["Alpha & X Group", "Alpha", "X Group"],
    ["Morning X & Cloud", "Morning", "Cloud"],
  ]) {
    const score = recordingScorer({ title: "Room (feat. " + guest + ")", artist, durationInSeconds: 200 });
    assert.ok(score("Room", [name], 200) < 1);
  }
});

test("a prior home spelling can locate an unindexed track only after verifying its source", async t => {
  const data = fakeStore(t);
  const { findRecording } = require(base + "shared/tools/resolveTrack");
  const query = { title: "Room", artist: "Choir", durationInSeconds: 200 };
  for (let i = 0; i < 15; i++) {
    data.set("tracks/choice-" + i, recording(200));
    data.set("trackSummaries/choice-" + i, recording(200));
  }
  data.set("trackSummaries/legacy", recording(200));
  data.set("tracks/legacy", { ...recording(200, ["CHOIR"]), title: "ROOM" });
  assert.equal((await findRecording(query)).id, "legacy");
  data.set("tracks/legacy", { ...recording(200, ["CHOIR"]), title: "ROOM (Live)" });
  assert.equal(await findRecording(query), null);
});

test("a cached concert is rejected and replaced with a studio lookup, preserving its explicit link", async t => {
  const data = fakeStore(t);
  const { getTrackDoc } = require(base + "shared/tools/getTrackDoc");
  const { documentKey } = require(base + "shared/http/callable");
  const query = { title: "Room", artist: "Choir", durationInSeconds: 200 };
  const cache = "retrieveTrackCaches/" + documentKey(query.title, query.artist, 200);
  const live = { ...recording(199), title: "Room - Live" };
  data.set("tracks/live", live);
  data.set(cache, { ...query, trackId: "live" });
  assert.equal(await getTrackDoc(query), null);
  assert.deepEqual((await getTrackDoc({ trackId: "live" })).data, live);
  const spotify = require(base + "integrations/spotify/client");
  t.mock.method(spotify, "searchTracks", async () => []);
  const provider = t.mock.method(globalThis, "fetch", async url => {
    assert.equal(new URL(url).hostname, "lrclib.net");
    return Response.json([{ ...candidate, name: "Room", artistName: "Choir", duration: 200 }]);
  });
  const result = await retrieveTrack(query);
  assert.equal(result.success, true);
  assert.notEqual(result.data.id, "live");
  assert.equal(data.get(cache).trackId, result.data.id);
  assert.equal(data.get("tracks/live"), live);
  assert.deepEqual(await retrieveTrack(query), result);
  assert.equal(provider.mock.callCount(), 1);
});

test("legacy cache rows require the right edition, singer, guests, automatic source and duration", async t => {
  const data = fakeStore(t);
  const { getTrackDoc } = require(base + "shared/tools/getTrackDoc");
  const { documentKey } = require(base + "shared/http/callable");
  const query = { title: "Room", artist: "Choir", durationInSeconds: 200 };
  const cache = "retrieveTrackCaches/" + documentKey(query.title, query.artist, 200);
  for (const [id, entry] of [
    ["old", { ...recording(200), title: "Room (Acoustic)" }],
    ["old", { ...recording(200), title: "Room (feat. Echo)" }],
    ["old", recording(200, ["Other Choir"])], ["old", recording(203)],
    ["old", { ...recording(200), lyricsTiming: "plain" }],
    ["choice-1", recording(200)],
  ]) {
    data.set(cache, { ...query, trackId: id });
    data.set("tracks/" + id, entry);
    assert.equal(await getTrackDoc(query), null);
    assert.ok(await getTrackDoc({ trackId: id }));
  }
  const remix = { ...query, title: "Room (Echo and Pine Remix)" };
  data.set("retrieveTrackCaches/" + documentKey(remix.title, remix.artist, 200), { ...remix, trackId: "id" });
  data.set("tracks/id", { ...recording(200, ["Choir", "Echo", "Pine"]), title: "Room - Echo and Pine Remix" });
  assert.ok(await getTrackDoc(remix));
  data.set("tracks/id", { ...recording(200, ["Choir", "Pine", "Ho"]), title: "Room - Echo and Pine Remix" });
  assert.equal(await getTrackDoc(remix), null, "a substring of an artist is not another collaborator");
});

test("verified player spellings are invalidated by any change to the saved recording", async t => {
  const data = fakeStore(t);
  const { getTrackDoc } = require(base + "shared/tools/getTrackDoc");
  const { createRetrieveTrackCacheDoc } = require(base + "shared/tools/createRetrieveTrackCacheDoc");
  const request = { title: "Room", artist: "에코", durationInSeconds: 200 };
  const saved = recording(200, ["Echo"]);
  data.set("tracks/studio", saved);
  await createRetrieveTrackCacheDoc({ ...request, trackId: "studio" }, saved);
  assert.equal((await getTrackDoc(request)).id, "studio");
  for (const changes of [{ title: "Room (Live)" }, { artists: ["Cover"] }, { durationInSeconds: 201 }]) {
    data.set("tracks/studio", { ...saved, ...changes });
    assert.equal(await getTrackDoc(request), null);
  }
});

test("the original player tolerance survives canonical lookup and the creation transaction", async t => {
  const data = fakeStore(t);
  await createTrackDoc("too-far", recording(204));
  const spotify = require(base + "integrations/spotify/client");
  t.mock.method(spotify, "searchTracks", async () => []);
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json([
    { ...candidate, name: "Room", artistName: "Choir", duration: 202 },
  ]));
  const query = { title: "ROOM", artist: "Choir", durationInSeconds: 200 };
  const reply = await retrieveTrack(query);
  assert.equal(reply.success, true);
  assert.notEqual(reply.data.id, "too-far");
  assert.equal(reply.data.data.durationInSeconds, 202);
  assert.ok(data.has("tracks/too-far"));
  assert.deepEqual(await retrieveTrack(query), reply);
  assert.equal(fetch.mock.callCount(), 1);
});

test("a verified localized lead survives both canonical lookup and concurrent indexing", async t => {
  const data = fakeStore(t);
  const spotify = require(base + "integrations/spotify/client");
  const names = require(base + "integrations/lrclib/localizedArtists");
  t.mock.method(spotify, "searchTracks", async () => []);
  t.mock.method(names, "confirmSpelling", async (from, to) => {
    assert.deepEqual(from, ["존 브라운", "루나 벨"]);
    assert.deepEqual(to, ["John Brown", "Luna Bell"]);
    return true;
  });
  const request = { title: "Room", artist: "존 브라운 및 루나 벨", durationInSeconds: 200 };
  await createTrackDoc("swapped", recording(200, ["Luna Bell", "John Brown"]));
  const match = { ...candidate, name: request.title, artistName: "John Brown, Luna Bell", id: 42, duration: 200,
    syncedLyrics: "[00:01]Opening scene\n[00:39]Cut to trees\n[01:55]Lights out\n[03:05]Last scene" };
  t.mock.method(globalThis, "fetch", async url =>
    Response.json(new URL(url).searchParams.has("artist_name") ? [] : [match]));
  const reply = await retrieveTrack(request);
  assert.equal(reply.success, true);
  assert.notEqual(reply.data.id, "swapped");
  assert.equal(reply.data.data.artists.join(", "), match.artistName);
  assert.deepEqual(data.get("tracks/swapped").artists, ["Luna Bell", "John Brown"]);
  assert.deepEqual(await retrieveTrack(request), reply);
});

test("an exact catalog correction first seen in a notification can be reused by the reader", async t => {
  fakeStore(t);
  const { cacheRecording } = require(base + "shared/tools/createRetrieveTrackCacheDoc");
  const { getTrackDoc } = require(base + "shared/tools/getTrackDoc");
  const stored = await createTrackDoc("corrected", recording(200));
  const search = { title: "Room", artist: "Choir", durationInSeconds: 203 };
  await cacheRecording(search, stored, false);
  assert.equal(await getTrackDoc(search), null);
  await cacheRecording(search, stored, true);
  assert.equal((await getTrackDoc(search)).id, "corrected");
  const distant = { ...search, durationInSeconds: 222 };
  await cacheRecording(distant, stored, true);
  assert.equal(await getTrackDoc(distant), null);
});
