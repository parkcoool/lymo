// Repair missing cells in explicitly selected public bot translations.
// Dry by default. No collection scans, song selection or handwritten text.
const { readFileSync } = require("node:fs");
const { parseArgs } = require("node:util");

function targets(input) {
  if (!Array.isArray(input) || !input.length || input.length > 100) throw new Error("Expected 1–100 targets.");
  const keys = new Set();
  const validId = value => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/u.test(value);
  for (const row of input) {
    if (!validId(row?.trackId) || !validId(row.storyId) || !row.updatedAt || typeof row.updatedAt !== "string" ||
      keys.has(row.storyId)) throw new Error("Invalid target or version.");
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
    rows.some(row => typeof row.text !== "string" || !(row.end > row.start && row.start >= 0)) ||
    rows.reduce((n, row) => n + row.text.length, 0) > 18_000) return;
  return rows;
}

function fillGaps(rows, saved, generated) {
  if (generated.length !== saved.length || saved.length !== rows.length) throw new Error("Line count changed.");
  const indices = [];
  const values = saved.map((value, i) => {
    const next = generated[i]?.trim();
    // Model may leave an instrumental, an ad lib or Korean text blank.
    // Never change an existing string or a Korean-only line.
    if (value !== null || !next || next.length > 700 || !/[가-힣]/u.test(next) ||
      !/[\p{Script=Latin}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(rows[i].text) ||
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
  const omissions = rows.filter((row, i) => saved[i] === null && flow.needsTranslation(row.text, "ko")).length;
  if (!omissions) return { state: "complete" };
  const generated = await flow.generateLyricsTranslationsFlow({ lyrics: rows, config: { language: "ko" } });
  const { indices, values } = fillGaps(rows, saved, generated);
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
