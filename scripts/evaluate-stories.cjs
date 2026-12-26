// Run manually against the active Vertex project. Never reads or writes app data.
const fs = require("node:fs");
const path = require("node:path");
const { performance } = require("node:perf_hooks");
const fixtures = require("../tests/quality/fixtures.cjs");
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
    const { lyricTranslations, wordNotes, sectionBreaks, sectionNotes } = result.story;
    result.checks = {
      allLines: lyricTranslations.length === lyrics.length,
      sections: sectionBreaks.length + 1 === sectionNotes.length && result.story.sectionNotesStatus === "READY",
      glossaryCompleted: result.story.generation.wordNotes?.skipped !== true,
      exactWords: wordNotes.every(({ lyricIndex, word }) => lyrics[lyricIndex]?.text.includes(word)),
      noInventedFacts: Object.values(result.story.generation).every(stage => !stage.groundedFacts?.length),
      targetLanguage: fixture.language === "ko" ? /[가-힣]/u.test(result.story.overview) : /[a-z]/i.test(result.story.overview),
      ...(fixture.id === "mixed" && { multilingual: [0, 3, 4, 6, 7].every(i => /[가-힣]/u.test(lyricTranslations[i] ?? "")),
        noRedundant: [1, 2, 5].every(i => lyricTranslations[i] === null) }),
      ...(fixture.id === "vocals" && { noRedundant: lyricTranslations.every(line => line === null) }),
      ...(fixture.id === "roof" && {
        longForm: lyricTranslations.every(line => !!line),
        repeat: [16, 28, 36, 40].every(start => [0, 1, 2, 3].every(i => lyricTranslations[start + i] === lyricTranslations[4 + i])),
      }),
      ...(fixture.id === "platform" && { repeat: lyricTranslations[2] === lyricTranslations[6] && lyricTranslations[3] === lyricTranslations[7] }),
      ...(fixture.id === "kitchen" && {
        mixedLine: lyricTranslations[1] === null && !!lyricTranslations[2],
        contrast: !wordNotes.some(n => n.lyricIndex === 2 && /거절|사양|권유|필요 없/u.test(n.note)),
      }),
      ...(fixture.id === "paper" && {
        mixedLine: !!lyricTranslations[2] && lyricTranslations[3] === null,
        sequence: /\b(first|before|ahead|earlier)\b/iu.test(lyricTranslations[0] ?? ""),
      }),
      ...(fixture.id === "compass" && {
        direction: /동쪽|동으로|동녘/u.test(lyricTranslations[0] ?? "") && /두|둘|2/u.test(lyricTranslations[0] ?? ""),
        negation: /안 |않|아니|아냐|못 |잃지|아닌|없/u.test(lyricTranslations[2] ?? ""),
      }),
      ...(fixture.id === "raincoat" && {
        noRedundant: lyricTranslations[12] === null,
        morning: /아침|오전/u.test(lyricTranslations[15] ?? "") &&
          !/오기 전|되기 전|밝기 전|아침 전/u.test(lyricTranslations[15] ?? ""),
        turn: /오른|우회전/u.test(lyricTranslations[14] ?? ""),
      }),
      ...(fixture.id === "cinder" && {
        morning: /morning/i.test(lyricTranslations[1] ?? "") &&
          !/\b(?:before|by) (?:the )?morning\b(?!['’]s end| (?:was |is )?(?:over|end|ends|ended|passed|passes|through)\b)/iu.test(lyricTranslations[1] ?? ""),
        noon: /before|prior/iu.test(lyricTranslations[3] ?? "") &&
          /past|after/iu.test(lyricTranslations[4] ?? ""),
      }),
      ...(fixture.id === "bridge" && {
        count: /\b(two|2|pair)\b/iu.test(lyricTranslations[1] ?? ""),
        opposite: /\b(backward[s]?|back|reverse)\b/iu.test(lyricTranslations[4] ?? ""),
        noRedundant: lyricTranslations[5] === null,
      }),
    };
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
  if (!included.length) throw new Error("Unknown fixtures");
  for (const fixture of included) {
    results.push(await evaluate(fixture));
    fs.writeFileSync(process.env.LYMO_EVAL_OUTPUT, JSON.stringify({ aiModels, results }, null, 2) + "\n");
  }
}
run().catch(error => { console.error(error.name); process.exitCode = 1; });
