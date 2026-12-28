const assert = require("node:assert/strict");
const { test } = require("node:test");

test("Functions discovery publishes all endpoints without starting AI or telemetry", () => {
  process.env.FUNCTIONS_EMULATOR = "true";
  process.env.GCLOUD_PROJECT = "demo-lymo";
  const handlers = require("../../apps/functions");
  assert.deepEqual(Object.keys(handlers).sort(), [
    "backfillTrackSummaries", "cleanExpiredServerData", "createReaction", "listFavorites", "maintainStoryRequests", "openCatalogTrack",
    "processStoryRequest", "recordStoryView", "reportStory", "requestStory", "retrieveTrackNotiV2",
    "retrieveTrackV2", "searchCatalog", "setFavorite", "syncTrackSummary",
  ]);
  for (const handler of Object.values(handlers)) assert.equal(typeof handler, "function");
  assert.equal(require.cache[require.resolve("genkit")], undefined);
  assert.equal(Object.keys(require.cache).some(key => key.replaceAll("\\", "/").includes("/@genkit-ai/firebase/")), false);
});

test("production Genkit initialization and provider errors keep input and output out of logs", () => {
  const { spawnSync } = require("node:child_process");
  const script = `
    process.env.GCLOUD_PROJECT = "fixture-lymo";
    delete process.env.FUNCTIONS_EMULATOR;
    process.env.ENABLE_FIREBASE_MONITORING = "true";
    process.env.K_SERVICE = "fixture";
    process.env.GENKIT_ENV = "dev";
    process.env.GENKIT_REFLECTION_ENABLED = "true";
    process.env.GENKIT_TELEMETRY_SERVER = "http://localhost.invalid";
    const { logs } = require("@opentelemetry/api-logs");
    const { trace } = require("@opentelemetry/api");
    const { BasicTracerProvider, InMemorySpanExporter, SimpleSpanProcessor } = require("@opentelemetry/sdk-trace-base");
    const exporter = new InMemorySpanExporter();
    const processor = new SimpleSpanProcessor(exporter);
    const provider = new BasicTracerProvider({ spanProcessors: [processor] });
    provider.addSpanProcessor?.(processor);
    trace.setGlobalTracerProvider(provider);
    logs.setGlobalLoggerProvider({ getLogger: () => ({ emit: record => console.log(JSON.stringify(record)) }) });
    global.fetch = async (url, opts) => {
      console.log("unexpected-export", url, opts.body);
      return new Response("ok");
    };
    const ai = require("./lib/apps/functions/src/config/genkit").default;
    if (process.env.GENKIT_ENV !== "prod" || process.env.GENKIT_REFLECTION_ENABLED !== "false") process.exit(5);
    if (process.env.ENABLE_FIREBASE_MONITORING !== "false") process.exit(2);
    if (Object.keys(require.cache).some(key => key.includes("@genkit-ai/firebase/"))) process.exit(3);
    const { logger } = require("genkit/logging");
    for (const level of ["debug", "info", "warn", "error"]) {
      logger[level]("private-marker", { output: "private-reply" }, new Error("private-exception"));
      logger[level]({ message: "private-object", metadata: { lyric: "private-lyric" } });
    }
    const flow = ai.defineFlow({ name: "privacyCheck" }, async value => value + "-reply");
    (async () => {
      const output = await flow("private-lyric");
      if (output !== "private-lyric-reply") process.exit(4);
      await require("genkit/tracing").flushTracing();
      await provider.forceFlush();
      console.log("flow-finished", JSON.stringify(exporter.getFinishedSpans().map(s => s.attributes)));
    })().catch(error => { console.error(error); process.exitCode = 1; });
  `;
  const result = spawnSync(process.execPath, ["-e", script], {
    cwd: require("node:path").resolve(__dirname, "../../apps/functions"), encoding: "utf-8", timeout: 20_000,
  });
  const logs = result.stdout + result.stderr;
  assert.equal(result.status, 0, logs);
  assert.doesNotMatch(logs, /private-(marker|reply|exception|object|lyric)/);
  assert.doesNotMatch(logs, /unexpected-export/);
  assert.match(logs, /flow-finished/);
  assert.match(logs, /Genkit error/);
  assert.match(logs, /Genkit warning/);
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

test("post-deploy checks require an active revision in the intended project and region for every target", () => {
  const { spawnSync } = require("node:child_process");
  const script = require("node:path").resolve(__dirname, "../../scripts/deploy-functions.mjs");
  const env = { ...process.env, LYMO_DATABASE_REGION: "europe-west1" };
  const verify = (inventory, ...args) => spawnSync(process.execPath, [
    script, "--verify", "--project", "demo-lymo", ...args,
  ], { input: JSON.stringify(inventory), encoding: "utf8", env });
  const entries = Object.keys(require("../../apps/functions")).map(id => {
    const region = id === "processStoryRequest" ? env.LYMO_DATABASE_REGION : "asia-northeast3";
    return { name: `projects/demo-lymo/locations/${region}/functions/${id}`, state: "ACTIVE",
      environment: "GEN_2", serviceConfig: { revision: id + "-00001" } };
  });
  const old = { name: "projects/demo-lymo/locations/asia-northeast3/functions/retrieveTrack", state: "FAILED" };
  const valid = verify([...entries, old]);
  assert.equal(valid.status, 0, valid.stderr);
  assert.match(valid.stdout, /Verified 15 active/);
  const story = entries.find(row => row.name.endsWith("/processStoryRequest"));
  const others = entries.filter(row => row !== story);
  assert.equal(verify(others, "--prepare").status, 0);
  assert.notEqual(verify(entries, "--list").status, 0);
  for (const invalid of [
    [], [story, story], [{ ...story, state: "FAILED" }], [{ ...story, environment: "GEN_1" }],
    [{ ...story, serviceConfig: { revision: " " } }],
    [{ ...story, name: story.name.replace("demo-lymo", "another-project") }],
    [{ ...story, name: story.name.replace("europe-west1", "asia-northeast3") }],
  ]) {
    const result = verify([...others, ...invalid]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /processStoryRequest/);
  }
});
