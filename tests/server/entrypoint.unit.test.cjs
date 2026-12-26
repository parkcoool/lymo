const assert = require("node:assert/strict");
const { test } = require("node:test");

test("Functions discovery publishes all endpoints without starting AI or telemetry", () => {
  process.env.FUNCTIONS_EMULATOR = "true";
  process.env.GCLOUD_PROJECT = "demo-lymo";
  const handlers = require("../../apps/functions");
  assert.deepEqual(Object.keys(handlers).sort(), [
    "backfillTrackSummaries", "cleanExpiredServerData", "createReaction", "maintainStoryRequests",
    "processStoryRequest", "recordStoryView", "requestStory", "retrieveTrackNotiV2",
    "retrieveTrackV2", "setFavorite", "syncTrackSummary",
  ]);
  for (const handler of Object.values(handlers)) assert.equal(typeof handler, "function");
  assert.equal(require.cache[require.resolve("genkit")], undefined);
  assert.equal(require.cache[require.resolve("@genkit-ai/firebase")], undefined);
});

test("the separate development entry registers all eight Genkit flows", async () => {
  process.env.FUNCTIONS_EMULATOR = "true";
  process.env.GCLOUD_PROJECT = "demo-lymo";
  const { ai } = require("../../apps/functions/lib/apps/functions/src/genkit.dev.js");
  const actions = await ai.registry.listActions();
  assert.deepEqual(Object.keys(actions).filter((key) => key.startsWith("/tool/")).sort(), [
    "/tool/getOrCreateTrack", "/tool/getRetrieveTrackCacheDoc", "/tool/getStoryDoc",
    "/tool/getTrackDoc", "/tool/searchLRCLib", "/tool/searchSpotify",
  ]);
  assert.deepEqual(Object.keys(actions).filter((key) => key.startsWith("/flow/")).sort(), [
    "/flow/generateLyricsTranslationsFlow", "/flow/generateSectionBreaksFlow",
    "/flow/generateSectionNotesFlow", "/flow/generateTrackInsightFlow",
    "/flow/generateTrackOverviewFlow", "/flow/generateWordNotesFlow",
    "/flow/retrieveTrack", "/flow/retrieveTrackNoti",
  ]);
});
