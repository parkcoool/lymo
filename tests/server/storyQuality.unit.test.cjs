const assert = require("node:assert/strict");
const { test } = require("node:test");

const { checkStory } = require("../quality/checks.cjs");
const { summarize } = require("../../scripts/summarize-stories.cjs");
const fixtures = require("../quality/fixtures.cjs");

function sample(id) {
  const fixture = fixtures.find(f => f.id === id);
  const story = {
    overview: "A quiet afternoon", sectionNotes: ["The wind has stopped."], sectionBreaks: [],
    lyricTranslations: fixture.lines.map(() => "short phrase"), sectionNotesStatus: "READY",
    generation: { wordNotes: {} }, wordNotes: [],
  };
  return { story, check: () => checkStory(fixture, story) };
}

test("Japanese time checks require both the correct hour and its relation to events", () => {
  const { story, check } = sample("cinder");
  for (const [first, second, expected] of [
    ["Before noon, the wind died down", "Just past noon, the rain fell", true],
    ["Prior to midday", "Shortly after midday", true],
    ["before 12 p.m.", "after 12 pm", true],
    ["Before dawn", "After sunset", false],
    ["Before noon", "Past nine", false],
    ["After noon", "Before noon", false],
    ["beforehand", "afterward", false],
  ]) {
    story.lyricTranslations[3] = first;
    story.lyricTranslations[4] = second;
    assert.equal(check().noon, expected, first + " / " + second);
  }
  for (const [line, expected] of [
    ["during the morning", true], ["before the morning was over", true],
    ["before morning", false], ["by the morning", false],
  ]) {
    story.lyricTranslations[1] = line;
    assert.equal(check().morning, expected, line);
  }
});

test("mixed-language lyrics need a translation, not a punctuated copy of the original", () => {
  for (const [id, translated] of [
    ["kitchen", "괜찮다고 말하지만 손은 떨려"],
    ["paper", "I smiled softly and said see you around."],
  ]) {
    const { story, check } = sample(id);
    const fixture = fixtures.find(item => item.id === id);
    story.lyricTranslations = fixture.lines.map(() => translated);
    story.lyricTranslations[id === "kitchen" ? 1 : 3] = null;
    assert.equal(check().translatedLines, true);
    story.lyricTranslations[2] = "  " + fixture.lines[2].toUpperCase() + "!";
    assert.equal(check().translatedLines, false);
  }
});

test("the offline checks detect missing foreign lines and a wrong-language explanation independently", () => {
  const { story, check } = sample("bridge");
  story.lyricTranslations[5] = null;
  assert.equal(check().translatedLines, true);
  story.lyricTranslations[0] = null;
  assert.equal(check().translatedLines, false);
  story.wordNotes = [{ lyricIndex: 1, word: "자전거", note: "대상이 잘못된 풀이" }];
  assert.equal(check().exactWords, true);
  assert.equal(check().noteLanguage, false);
  story.wordNotes[0].note = "A bicycle";
  story.wordNotes[0].lyricIndex = 0;
  assert.equal(check().noteLanguage, true);
  assert.equal(check().exactWords, false);
  story.sectionNotes[0] = "이 문단은 영어로 설명해야 해요.";
  assert.equal(check().noteLanguage, false);
  story.generation.wordNotes.skipped = true;
  assert.equal(check().glossaryCompleted, false);
});

test("offline reports keep failure counts, separate opening timings and exclude the generated text", () => {
  const { story } = sample("cinder");
  story.lyricTranslations[1] = "during the morning";
  story.lyricTranslations[3] = "before noon";
  story.lyricTranslations[4] = "just after noon";
  const model = "vertexai/gemini-3.8-flash";
  const trial = { aiModels: { version: 1 }, results: [{
    id: "cinder", lines: story.lyricTranslations.length, story, elapsedMs: 5000,
    opening: { available: true, elapsedMs: 810, text: "private preview" },
    calls: [{ model }, { model, usage: { totalTokens: 60 } }],
  }] };
  const again = structuredClone(trial);
  again.results[0].elapsedMs = 9000;
  again.results[0].opening = { available: false, elapsedMs: 3500 };
  again.results[0].story.generation.wordNotes.skipped = true;
  const failure = { ...trial, results: [{ id: "cinder", lines: 8, error: "private failure", elapsedMs: 30000 }] };
  const partial = structuredClone(trial);
  partial.results[0].story.sectionNotesStatus = "FAILED";
  const missingSections = summarize([partial]);
  assert.deepEqual(missingSections.failures, { sections: 1 });
  assert.equal(missingSections.completed, 0);
  assert.deepEqual(missingSections.finishMs, { samples: 0 });
  const data = summarize([trial, again, failure]);
  assert.deepEqual(data.failures, { glossaryCompleted: 1, generation: 1 });
  assert.deepEqual([data.samples, data.completed, data.allChecksPassed], [3, 2, 1]);
  assert.deepEqual(data.calls[model], { attempts: 4, recorded: 2, totalTokens: 120 });
  assert.deepEqual(data.finishMs, { samples: 2, min: 5000, median: 7000, max: 9000 });
  assert.deepEqual(data.openingMs, { samples: 1, min: 810, median: 810, max: 810 });
  assert.doesNotMatch(JSON.stringify(data), /private|morning|noon|afternoon/);
  assert.throws(() => summarize([trial, { ...trial, aiModels: { version: 2 } }]), /separately/);
  assert.throws(() => summarize([{ ...trial, results: [...trial.results, ...trial.results] }]), /duplicated/);
});
