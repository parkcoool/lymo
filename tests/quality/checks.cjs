// Checks for the original evaluation fixtures only. These are review
// signals, not proof that a generated interpretation is accurate.
const untranslated = {
  kitchen: [1], paper: [3], mixed: [1, 2, 5], bridge: [5], raincoat: [12],
};

function checkStory(fixture, story) {
  const inTarget = text => typeof text === "string" &&
    (fixture.language === "ko" ? /[가-힣]/u.test(text) : /[a-z]{2}/iu.test(text));
  const comparable = text => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const keepOriginal = index => fixture.id === "vocals" || untranslated[fixture.id]?.includes(index);
  const { lyricTranslations, wordNotes, sectionBreaks, sectionNotes } = story;
  return {
    allLines: lyricTranslations.length === fixture.lines.length,
    sections: sectionBreaks.length + 1 === sectionNotes.length && story.sectionNotesStatus === "READY",
    glossaryCompleted: story.generation.wordNotes?.skipped !== true,
    exactWords: wordNotes.every(({ lyricIndex, word }) => fixture.lines[lyricIndex]?.includes(word)),
    noUnexpectedSources: Object.values(story.generation).every(stage => !stage.groundedFacts?.length),
    targetLanguage: inTarget(story.overview),
    translatedLines: fixture.lines.every((original, i) => {
      const line = lyricTranslations[i];
      if (keepOriginal(i)) return line === null;
      return inTarget(line) && comparable(line) !== comparable(original);
    }),
    noteLanguage: wordNotes.every(({ note }) => inTarget(note)) &&
      sectionNotes.every(text => text === null || inTarget(text)),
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
      noon: /\b(?:before|prior to|ahead of)\s+(?:noon|midday|12\s*p\.?m\.?)\b/iu.test(lyricTranslations[3] ?? "") &&
        /\b(?:past|after)\s+(?:noon|midday|12\s*p\.?m\.?)\b/iu.test(lyricTranslations[4] ?? ""),
    }),
    ...(fixture.id === "bridge" && {
      count: /\b(two|2|pair)\b/iu.test(lyricTranslations[1] ?? ""),
      opposite: /\b(backward[s]?|back|reverse)\b/iu.test(lyricTranslations[4] ?? ""),
      noRedundant: lyricTranslations[5] === null,
    }),
  };
}

module.exports = { checkStory };
