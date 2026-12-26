// Offline. Re-evaluate saved Vertex trials with today's fixture checks.
// Keep the publishable report free of prompts, responses and file paths.
const fs = require("node:fs");
const { isDeepStrictEqual } = require("node:util");
const fixtures = require("../tests/quality/fixtures.cjs");
const { checkStory } = require("../tests/quality/checks.cjs");

function distribution(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  const n = sorted.length;
  if (!n) return { samples: 0 };
  return {
    samples: n,
    min: sorted[0],
    median: (sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2,
    max: sorted[n - 1],
  };
}

function summarize(trials) {
  if (!trials.length) throw new Error("Pass one or more evaluation files");
  const models = trials[0].aiModels;
  if (!models || !trials.every(t => isDeepStrictEqual(t.aiModels, models))) {
    throw new Error("Summarize each model and prompt configuration separately");
  }
  const byId = new Map(fixtures.map(item => [item.id, item]));
  const failures = {};
  const calls = {};
  const records = [];
  for (const [i, trial] of trials.entries()) {
    if (!Array.isArray(trial.results) || !trial.results.length) throw new Error("Empty trial");
    const seen = new Set();
    for (const row of trial.results) {
      const fixture = byId.get(row.id);
      if (!fixture || seen.has(row.id) || row.lines !== fixture.lines.length) {
        throw new Error("Unknown, duplicated or changed fixture");
      }
      seen.add(row.id);
      const validMs = ms => Number.isFinite(ms) && ms >= 0;
      if (!validMs(row.elapsedMs) || (row.opening?.available && !validMs(row.opening.elapsedMs))) {
        throw new Error("Missing or invalid measurement");
      }
      const checks = !row.error && row.story ? checkStory(fixture, row.story) : null;
      // A partial result is still useful for diagnostics. Include only
      // finished lyric, overview and section stages in finish timings.
      const complete = checks?.allLines && checks.sections && row.story.overview?.trim();
      const failed = checks ? Object.entries(checks)
        .filter(([, ok]) => !ok).map(([key]) => key) : ["generation"];
      for (const key of failed) failures[key] = (failures[key] ?? 0) + 1;
      for (const call of row.calls ?? []) {
        if (typeof call.model !== "string" || !/^vertexai\/gemini-[\w.-]+$/.test(call.model)) throw new Error("Unknown model");
        const stats = calls[call.model] ??= { attempts: 0, recorded: 0, totalTokens: 0 };
        stats.attempts++;
        if (Number.isFinite(call.usage?.totalTokens)) {
          stats.recorded++;
          stats.totalTokens += call.usage.totalTokens;
        }
      }
      records.push({
        trial: i + 1, fixture: fixture.id,
        openingMs: row.opening?.available ? row.opening.elapsedMs : null,
        finishMs: complete ? row.elapsedMs : null, failed,
      });
    }
  }
  return {
    samples: records.length,
    completed: records.filter(r => Number.isFinite(r.finishMs)).length,
    allChecksPassed: records.filter(r => !r.failed.length).length,
    failures,
    openingMs: distribution(records.map(r => r.openingMs)),
    finishMs: distribution(records.map(r => r.finishMs)),
    calls, records,
  };
}

if (require.main === module) {
  const trials = process.argv.slice(2).map(file => JSON.parse(fs.readFileSync(file, "utf8")));
  process.stdout.write(JSON.stringify(summarize(trials), null, 2) + "\n");
}

module.exports = { summarize };
