// Repair missing cells in explicitly selected public bot translations.
// Dry by default. No collection scans, song selection or handwritten text.
const { readFileSync } = require("node:fs");
const { parseArgs } = require("node:util");
const { FieldValue } = require("firebase-admin/firestore");
// Require a letter outside Hangul. Script-specific digits, punctuation,
// emoji and combining marks do not constitute a foreign lyric.
const foreignText = /(?=\p{L})[^\p{Script=Hangul}\p{Script=Common}\p{Script=Inherited}]/u;

function reviewedLines(indices) {
  return Array.isArray(indices) && indices.length > 0 && indices.length <= 300 &&
    new Set(indices).size === indices.length && indices.every(i => Number.isInteger(i) && i >= 0 && i < 300);
}

function targets(input) {
  if (!Array.isArray(input) || !input.length || input.length > 100) throw new Error("Expected 1–100 targets.");
  const keys = new Set();
  const validId = value => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/u.test(value);
  for (const row of input) {
    if (!validId(row?.trackId) || !validId(row.storyId) || !row.updatedAt || typeof row.updatedAt !== "string" ||
      keys.has(row.storyId) || Object.keys(row).some(key =>
        !["trackId", "storyId", "updatedAt", "reviewedIndices"].includes(key)) ||
      (row.reviewedIndices !== undefined && !reviewedLines(row.reviewedIndices))) {
      throw new Error("Invalid target, version or review list.");
    }
    keys.add(row.storyId);
  }
  return input;
}

function eligible(story, track, target) {
  const rows = track?.lyrics?.[story?.lyricsProvider];
  if (story?.trackId !== target.trackId || story?.updatedAt !== target.updatedAt ||
    story?.language !== "ko" || story?.userId !== "bot" || !story?.overview?.trim() ||
    track?.lyricsTiming === "plain" || !Array.isArray(rows) || !rows.length || rows.length > 300 ||
    !Array.isArray(story.lyricTranslations) || rows.length !== story.lyricTranslations.length ||
    rows.some(row => typeof row?.text !== "string" || !(row.end > row.start && row.start >= 0)) ||
    rows.reduce((n, row) => n + row.text.length, 0) > 18_000) return;
  if (target.reviewedIndices !== undefined && (!reviewedLines(target.reviewedIndices) ||
    target.reviewedIndices.some(i => i >= rows.length || story.lyricTranslations[i] !== null ||
      !foreignText.test(rows[i].text)))) return;
  return rows;
}

function comparable(text) {
  return text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu, "");
}

function fillGaps(rows, saved, generated, reviewed) {
  if (generated.length !== saved.length || saved.length !== rows.length) throw new Error("Line count changed.");
  const indices = [];
  const values = saved.map((value, i) => {
    const next = generated[i]?.trim();
    // Model may leave an instrumental, an ad lib or Korean text blank.
    // Never change an existing string or a Korean-only line.
    if ((reviewed && !reviewed.has(i)) || value !== null || !next || next.length > 700 ||
      !/[가-힣]/u.test(next) || !foreignText.test(rows[i].text) || comparable(next) === comparable(rows[i].text) ||
      /[<>\p{Cc}\p{Cf}]|https?:|www\./iu.test(next)) return value;
    indices.push(i);
    return next;
  });
  return { indices, values };
}

async function complete(db, target, flow, apply) {
  const ref = db.collection("stories").doc(target.storyId);
  const track = db.collection("tracks").doc(target.trackId);
  const [storyDoc, trackDoc] = await db.getAll(ref, track);
  const story = storyDoc.data();
  const rows = eligible(story, trackDoc.data(), target);
  if (!rows) return { state: "ineligible" };
  const saved = story.lyricTranslations;
  // A short repeated phrase can look like an ad lib. If individual lines
  // were checked, never write outside that explicit list.
  const reviewed = target.reviewedIndices && new Set(target.reviewedIndices);
  const omissions = reviewed?.size ??
    rows.filter((row, i) => saved[i] === null && flow.needsTranslation(row.text, "ko")).length;
  if (!omissions) return { state: "complete" };
  async function generate(lyrics) {
    try {
      return await flow.generateLyricsTranslationsFlow({ lyrics, config: { language: "ko" } });
    } catch (error) {
      if (flow.OmittedTranslationsError && error instanceof flow.OmittedTranslationsError) {
        return lyrics.map(() => null);
      }
      throw error;
    }
  }
  const generated = await generate(rows);
  let result = fillGaps(rows, saved, generated, reviewed);
  // When the only reviewed phrase was skipped or left in its source
  // language, try it alone once. Never retry an entire set line by line.
  if (reviewed?.size === 1 && rows.length > 1 && !result.indices.length) {
    const [index] = reviewed;
    const single = await generate([rows[index]]);
    if (single.length !== 1) throw new Error("Line count changed.");
    result = fillGaps(rows, saved, generated.with(index, single[0]), reviewed);
  }
  const { indices, values } = result;
  if (!indices.length || !apply) return { state: "preview", omissions, filled: indices.length };

  // Generate once outside the transaction. A changed source or an intervening
  // publication must never receive these cells, even on a transaction retry.
  return db.runTransaction(async tx => {
    const [current, source] = await tx.getAll(ref, track);
    if (!current.updateTime?.isEqual(storyDoc.updateTime) || !source.updateTime?.isEqual(trackDoc.updateTime)) {
      return { state: "changed" };
    }
    const updatedAt = new Date().toISOString();
    tx.update(ref, {
      // A report for a previous preview must never capture the new lines.
      ...(story.previewVersion !== undefined && { previewVersion: FieldValue.delete() }),
      lyricTranslations: values,
      updatedAt,
      lastTranslationFill: { indices, previousVersion: story.updatedAt, ...flow.model },
    });
    return { state: "filled", omissions, filled: indices.length, updatedAt };
  });
}

async function main() {
  const { values } = parseArgs({ options: {
    project: { type: "string" }, file: { type: "string" }, apply: { type: "boolean" },
  } });
  if (!/^[a-z][a-z0-9-]{4,29}$/u.test(values.project ?? "") || !values.file ||
    process.env.FIRESTORE_EMULATOR_HOST || process.env.FUNCTIONS_EMULATOR ||
    values.project.startsWith("demo-")) throw new Error("Expected real project and target file.");
  const rows = targets(JSON.parse(readFileSync(values.file, "utf8")));
  process.env.GCLOUD_PROJECT = process.env.GOOGLE_CLOUD_PROJECT = values.project;
  process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: values.project });
  const root = "../apps/functions/lib/apps/functions/src/";
  const { admin } = require(root + "config");
  const flow = {
    ...require(root + "domains/lyric/flows/generateLyricTranslations/flow"),
    model: require(root + "config/aiModels").aiModels.lyricTranslations,
  };
  const app = admin.initializeApp({ projectId: values.project }, "translation-maintenance");
  try {
    const db = app.firestore();
    if (db.projectId !== values.project) throw new Error("Firestore project mismatch.");
    for (const [i, target] of rows.entries()) {
      const result = await complete(db, target, flow, Boolean(values.apply));
      console.log(JSON.stringify({ position: i + 1, ...result }));
    }
  } finally {
    await Promise.all([app.delete(), admin.app().delete()]);
  }
}

module.exports = { targets, eligible, fillGaps, complete };
if (require.main === module) main().catch(error => {
  // Never print SDK errors, prompts, names, ids or lyrics.
  console.error("Translation check stopped", error.name);
  process.exitCode = 1;
});
