const assert = require("node:assert/strict");
const { test } = require("node:test");

const { checkStory } = require("../quality/checks.cjs");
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
