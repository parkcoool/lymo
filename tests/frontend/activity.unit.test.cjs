const test = require("node:test");
const assert = require("node:assert/strict");
const { record, restoreWeek, calendarDay, summarize } = require("../../apps/frontend/src/entities/activity/week.ts");
const { createReading } = require("../../apps/frontend/src/entities/activity/reading.ts");

test("an off week never records playback or changes its saved state", () => {
  const off = restoreWeek(null, 240);
  assert.equal(record(off, "visit", 240), off);
  assert.equal(record(off, { type: "ready", ms: 450, generating: true }, 240), off);
  assert.equal(restoreWeek('{"enabled":1,"days":[]}', 240).enabled, false);
  assert.deepEqual(summarize(off, 240).days.map(x => x.day), [234, 235, 236, 237, 238, 239, 240]);
});

test("only seven local calendar days and allowlisted numeric counters survive restore", () => {
  const days = [
    { day: 1, likes: 50 }, { day: 8, likes: 2, title: "private", ms: "private", song: { lyrics: "lyric-payload" } },
    { day: 8, likes: 44 }, { day: 9, likes: 4 }, { day: 2, lines: -1, visits: 1, reads: "4" },
  ];
  const week = restoreWeek(JSON.stringify({ enabled: true, days, query: "sensitive" }), 8);
  assert.equal(week.days.length, 2);
  assert.doesNotMatch(JSON.stringify(week), /private|sensitive|lyric-payload|query|title|song|lyrics/);
  const result = summarize(week, 8);
  assert.equal(result.sum.lines, 0);
  assert.equal(result.sum.likes, 2);
  assert.equal(result.sum.reads, 0);
  assert.equal(result.activeDays, 1);
  assert.equal(record(week, "visit", 9).days.length, 2);
  assert.equal(calendarDay(new Date(2026, 11, 31, 23, 59)) + 1, calendarDay(new Date(2027, 0, 1, 0, 1)));
});

test("search counters separate successful, empty and failed searches and new local saves", () => {
  const week = ["visit", "matched", "matched", "empty", "outage", "like", "word", "line", "line", "open"]
    .reduce((w, action) => record(w, action, 18), { enabled: true, days: [] });
  const { sum, activeDays } = summarize(week, 18);
  assert.equal(activeDays, 1);
  assert.equal(sum.searches, 4);
  assert.equal(sum.matches, 2);
  assert.equal(sum.misses, 1);
  assert.equal(sum.outages, 1);
  assert.equal(sum.words, 1);
  assert.equal(sum.lines, 2);
  assert.equal(sum.likes, 1);
});

test("a generated story counts once and excludes time hidden behind another app", () => {
  const events = [];
  let time = 70;
  const reading = createReading(action => events.push(action), () => time);
  reading.active(true);
  reading.identify("identified");
  reading.pending();
  time += 750;
  reading.active(false);
  time += 60000;
  reading.present(false);
  reading.active(true);
  time += 230;
  reading.identify("identified");
  reading.present(false);
  time += 8100;
  reading.present(true);
  reading.present(true);
  reading.close();
  assert.deepEqual(events, ["open", "identified", { type: "ready", generating: true, ms: 980 }, "finished"]);
});

test("a cached story, an unfocused screen and a reader who leaves early remain distinct", () => {
  let time = 500;
  const events = [];
  const session = () => createReading(action => events.push(action), () => time);
  session().close();
  const loading = session();
  loading.active(true);
  loading.identify("unknown");
  loading.close();
  loading.present(true);
  loading.close();
  const cache = session();
  cache.active(true);
  time += 154;
  cache.present(true);
  cache.close();
  assert.deepEqual(events, ["open", "unknown", "early", "open", { type: "ready", generating: false, ms: 154 }, "finished"]);
});

test("only interpretation visible in the current mode counts as ready", () => {
  const { hasReadableInterpretation: readable } = require("../../apps/frontend/src/entities/activity/reading.ts");
  const mode = { readingMode: "listen", showOriginal: true, showTranslation: true, showSectionNotes: true };
  const line = [{ note: null, lyrics: [{ text: "하늘", translation: "Sky" }] }];
  const note = [{ note: "이야기", lyrics: [] }];
  assert.equal(readable(mode, "이야기", note), false);
  assert.equal(readable(mode, "이야기", [], true), true);
  assert.equal(readable(mode, "", [], true), false);
  assert.equal(readable(mode, "", line), true);
  assert.equal(readable({ ...mode, showTranslation: false }, "", line), false);
  const learn = { ...mode, readingMode: "learn" };
  assert.equal(readable(learn, "", line), false);
  assert.equal(readable(learn, "", note), true);
  assert.equal(readable({ ...learn, showSectionNotes: false }, "", note), false);
  assert.equal(readable({ ...learn, showOriginal: false }, "", line), true);
  assert.equal(readable(learn, "이야기", []), true);
});

test("a successful retry counts once and deliberately hidden translations do not count as abandonment", () => {
  const events = [];
  const reading = createReading(action => events.push(action), () => 5);
  reading.active(true);
  reading.identify("unknown");
  reading.identify("unknown");
  reading.retryRecognition();
  reading.identify("identified");
  reading.identify("identified");
  reading.present(true, false);
  reading.close();
  assert.deepEqual(events, ["open", "unknown", "identified", "finished"]);
});

test("a reading sheet receives the timer when Android blurs the underlying screen", () => {
  const events = [];
  let time = 0;
  const reading = createReading(event => events.push(event), () => time);
  reading.active(true);
  reading.pending();
  time = 200;
  reading.active(true, "sheet");
  reading.active(false);
  time = 800;
  reading.active(false, "sheet");
  time = 9000;
  reading.present(false);
  reading.active(true, "sheet");
  time = 9500;
  reading.present(false);
  reading.active(false, "sheet");
  reading.active(true);
  reading.present(true);
  reading.close();
  assert.deepEqual(events, ["open", { type: "ready", generating: true, ms: 1300 }, "finished"]);
});
