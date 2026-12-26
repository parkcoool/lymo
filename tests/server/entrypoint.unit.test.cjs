const assert = require("node:assert/strict");
const { test } = require("node:test");

test("Functions discovery publishes all endpoints without starting AI or telemetry", () => {
  process.env.FUNCTIONS_EMULATOR = "true";
  process.env.GCLOUD_PROJECT = "demo-lymo";
  const handlers = require("../../apps/functions");
  assert.deepEqual(Object.keys(handlers).sort(), [
    "backfillTrackSummaries", "cleanExpiredServerData", "createReaction", "listFavorites", "maintainStoryRequests", "openCatalogTrack",
    "processStoryRequest", "recordStoryView", "requestStory", "retrieveTrackNotiV2",
    "retrieveTrackV2", "searchCatalog", "setFavorite", "syncTrackSummary",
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

test("deploy targets explicitly name the current handlers and omit legacy and extension functions", () => {
  const { spawnSync } = require("node:child_process");
  const script = require("node:path").resolve(__dirname, "../../scripts/deploy-functions.mjs");
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
  const targets = (...args) => {
    const result = run("--list", ...args);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim().split(",").sort();
  };
  const handlers = require("../../apps/functions");
  assert.deepEqual(targets(), Object.keys(handlers).map(name => "functions:default:" + name).sort());
  assert.deepEqual(targets("--prepare"), [
    "functions:default:backfillTrackSummaries", "functions:default:retrieveTrackNotiV2",
    "functions:default:retrieveTrackV2", "functions:default:syncTrackSummary",
  ]);
  assert.notEqual(run().status, 0);
  assert.notEqual(run("--force").status, 0);
});
