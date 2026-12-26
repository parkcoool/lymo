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
const { retrieveTrackNoti } = require(base + "domains/notification/flows/retrieveTrackNoti/flow");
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
    async get() {
      const docs = Array.from(data.entries()).filter(([path, value]) => path.startsWith(name + "/") &&
        this.conditions.every(([key, op, v]) => op === "==" && value[key] === v));
      return { docs: docs.slice(0, this.max).map(([path, value]) => ({ id: path.split("/")[1], data: () => value })) };
    },
  }));
  t.mock.method(db, "runTransaction", fn => fn({
    get: ref => ref.get(), set: (ref, value) => data.set(ref.path, value),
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

test("a one-second difference reuses a verified summary without contacting providers", async t => {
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
  assert.deepEqual(await retrieveTrack(input), reply);
  assert.deepEqual(calls, ["accounts.spotify.com", "api.spotify.com", "lrclib.net"]);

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
