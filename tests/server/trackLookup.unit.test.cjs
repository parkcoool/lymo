const assert = require("node:assert/strict");
const { test } = require("node:test");

process.env.FUNCTIONS_EMULATOR = "true";
process.env.GCLOUD_PROJECT = "demo-lymo";
process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:1";
const base = "../../apps/functions/lib/apps/functions/src/";
require(base + "config/firebase");
const db = require("firebase-admin").firestore();
const { retrieveTrack } = require(base + "domains/track/flows/retrieveTrack/flow");
const { documentKey } = require(base + "shared/http/callable");
const { ERROR_CODES } = require("../../apps/functions/lib/packages/schemas/src/error");
const input = { title: "Demo", artist: "Test", durationInSeconds: 30 };
const track = {
  title: input.title, artists: [input.artist], album: null, albumArt: "",
  durationInSeconds: 30, publishedAt: null, createdAt: "2026-01-01T00:00:00.000Z",
  stats: { favoriteCount: 0, viewCount: 0 }, storyCount: 0,
  lyrics: { lrclib: [{ start: 1, end: 10, text: "예시" }] },
};

test("ID, cache hit and missing ID are served without any model or provider code", async (t) => {
  const reads = [];
  t.mock.method(db, "collection", (name) => ({
    doc(id) {
      return { async get() {
        reads.push([name, id]);
        return {
          id, exists: id !== "missing",
          data: () => name === "tracks" ? { ...track, internal: "hidden" } : { trackId: "sample" },
        };
      } };
    },
  }));
  const stored = { success: true, data: { id: "sample", data: track } };
  assert.deepEqual(await retrieveTrack({ trackId: "sample" }), stored);
  assert.deepEqual(await retrieveTrack(input), stored);
  const miss = await retrieveTrack({ trackId: "missing" });
  assert.equal(miss.error, ERROR_CODES.TRACK_NOT_FOUND);
  assert.deepEqual(reads, [
    ["tracks", "sample"],
    ["retrieveTrackCaches", documentKey("Demo", "Test", 30)],
    ["tracks", "sample"],
    ["tracks", "missing"],
  ]);
  for (const mod of ["genkit", base + "integrations/spotify", base + "integrations/lrclib"]) {
    assert.equal(require.cache[require.resolve(mod)], undefined);
  }
});

test("a metadata miss loads only the catalog client and returns a known error in demo mode", async (t) => {
  t.mock.method(db, "collection", () => ({
    doc: () => ({ get: async () => ({ data: () => undefined }) }),
    where() { return this; },
    limit() { return this; },
    select() { return this; },
    get: async () => ({ docs: [] }),
  }));
  const network = t.mock.method(globalThis, "fetch", async () => assert.fail("Unexpected external request"));
  const result = await retrieveTrack(input);
  assert.equal(result.error, ERROR_CODES.EXTERNAL_TRACK_NOT_FOUND);
  assert.equal(network.mock.callCount(), 0);
  assert.ok(require.cache[require.resolve(base + "integrations/spotify")]);
  assert.equal(require.cache[require.resolve("genkit")], undefined);
});
