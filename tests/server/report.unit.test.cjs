const assert = require("node:assert/strict");
const test = require("node:test");
const { reportedOutput, draftOutput } =
  require("../../apps/functions/lib/apps/functions/src/domains/social/reportedOutput");

test("a whole draft and its completed reading retain the same AI text, never reporter or lyric fields", () => {
  const fact = { claim: "검토 대상", sources: [{ url: "https://example.org" }] };
  const source = { overview: "배경", sectionBreaks: [1], sectionNotes: ["앞", "뒤"],
    lyricTranslations: ["하나", null, "셋"], wordNotes: [{ word: "sensitive", lyricIndex: 0, note: "풀이" }],
    lyrics: ["sensitive"], ownerUid: "sensitive", generation: {
      overview: { groundedFacts: [fact] }, sectionNotes: { groundedFacts: [{ ...fact, sectionIndex: 0 }] },
    } };
  const original = reportedOutput(source);
  assert.doesNotMatch(JSON.stringify(original), /sensitive|ownerUid/);
  const draft = draftOutput({
    ...source, overview: { value: source.overview, groundedFacts: [fact] },
    sectionNotes: { value: source.sectionNotes, groundedFacts: [{ ...fact, sectionIndex: 0 }] },
  });
  assert.deepEqual(reportedOutput(draft), original);
  assert.deepEqual(reportedOutput(source, 1), {
    sections: [{ index: 0, note: "앞" }], sectionFacts: [{ ...fact, sectionIndex: 0 }],
  });
  assert.deepEqual(reportedOutput(source, 2), {
    sections: [{ index: 1, note: "뒤" }], translations: [{ index: 2, translation: "셋" }],
  });
  assert.equal(reportedOutput({ sectionNotes: ["null"] }, 0), undefined);
});

test("legacy paragraph boundaries keep the exact same note and sources as the player", () => {
  const sectionBreaks = [1, 0, 1, -1, 3, 4, 1.5];
  const source = { sectionBreaks,
    sectionNotes: Array.from({ length: 8 }, (_, i) => "문단" + i),
    sectionFacts: Array.from({ length: 8 }, (_, sectionIndex) => ({ sectionIndex, claim: "근거" + sectionIndex })) };
  for (const [line, index] of [1, 0, 7, 7].entries()) {
    assert.deepEqual(reportedOutput(source, line, 4), {
      sections: [{ index, note: "문단" + index }], sectionFacts: [source.sectionFacts[index]],
    });
  }
});
