// Run manually against the active Vertex project. Never reads or writes app data.
const fs = require("node:fs");
const path = require("node:path");
const { performance } = require("node:perf_hooks");
const fixtures = require("../tests/quality/fixtures.cjs");
const { checkStory } = require("../tests/quality/checks.cjs");
if (!process.env.GCLOUD_PROJECT || !process.env.LYMO_EVAL_OUTPUT || process.env.LYMO_VERTEX_EVALUATION !== "yes") {
  throw new Error("Set GCLOUD_PROJECT, LYMO_EVAL_OUTPUT and LYMO_VERTEX_EVALUATION=yes to run paid model evaluation.");
}
if (process.env.GCLOUD_PROJECT.startsWith("demo-") || process.env.FUNCTIONS_EMULATOR === "true") {
  throw new Error("This evaluation requires a real Vertex project and no Firebase emulator.");
}
const base = path.resolve(__dirname, "../apps/functions/lib/apps/functions/src");
const { generateStory } = require(base + "/domains/story/flows/generateStory/flow");
const { aiModels } = require(base + "/config/aiModels");
const { generateOpening } = require(base + "/domains/story/flows/generateOpening/flow");
const ai = require(base + "/config/genkit").default;
const generate = ai.generate.bind(ai);
let requests = [];
ai.generate = async options => {
  const call = { model: options.model, search: !!options.config?.googleSearchRetrieval };
  requests.push(call);
  const response = await generate(options);
  call.usage = response.usage;
  return response;
};
const generators = {
  generateTranslations: require(base + "/domains/lyric/flows/generateLyricTranslations/flow").generateLyricsTranslationsFlow,
  generateWordNotes: require(base + "/domains/lyric/flows/generateWordNotes/flow").generateWordNotesFlow,
  generateOverview: require(base + "/domains/track/flows/generateTrackOverview/flow").generateTrackOverviewFlow,
  generateSectionBreaks: require(base + "/domains/story/flows/generateSectionBreaks/flow").generateSectionBreaksFlow,
  generateSectionNotes: require(base + "/domains/story/flows/generateSectionNotes/flow").generateSectionNotesFlow,
};
async function evaluate(fixture) {
  const stages = {};
  const lyrics = fixture.lines.map((text, i) => ({ text, start: i * 5, end: (i + 1) * 5 }));
  // Time the transient reading separately. No story, user or claim is created.
  const openingStart = performance.now();
  const opening = {};
  try {
    opening.text = await generateOpening({ lyrics, language: fixture.language }, AbortSignal.timeout(3500));
    opening.available = !!opening.text;
  } catch (error) {
    opening.error = error.status ?? error.name;
    opening.available = false;
  }
  opening.elapsedMs = Math.round(performance.now() - openingStart);
  const start = performance.now();
  const input = {
    track: { title: "Original test " + fixture.id, artists: ["Lymo Studio"], album: null, lyrics: { lrclib: lyrics } },
    lyricsProvider: "lrclib", language: fixture.language, checkpoint: {}, signal: AbortSignal.timeout(130000),
    saveField: async key => { stages[key] = Math.round(performance.now() - start); },
  };
  requests = [];
  const result = { id: fixture.id, lines: lyrics.length, opening, stages, calls: requests };
  try {
    result.story = await generateStory(input, generators);
    result.checks = checkStory(fixture, result.story);
    if (Object.values(result.checks).includes(false)) process.exitCode = 1;
  } catch (error) {
    result.error = error.code ?? error.name;
    process.exitCode = 1;
  }
  result.elapsedMs = Math.round(performance.now() - start);
  console.log(result.id, result.elapsedMs, result.error ?? result.story.sectionNotesStatus);
  return result;
}

async function run() {
  const results = [];
  const subset = process.argv.slice(2);
  const included = fixtures.filter(item => !subset.length || subset.includes(item.id));
  if (!included.length || included.length !== (subset.length ? new Set(subset).size : fixtures.length)) {
    throw new Error("Unknown fixtures");
  }
  for (const fixture of included) {
    results.push(await evaluate(fixture));
    fs.writeFileSync(process.env.LYMO_EVAL_OUTPUT, JSON.stringify({ aiModels, results }, null, 2) + "\n");
  }
}
run().catch(error => { console.error(error.name); process.exitCode = 1; });
