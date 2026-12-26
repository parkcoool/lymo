const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");

function moduleAt(relative, mocks = {}) {
  const filename = path.resolve(__dirname, "../../apps/frontend/src", relative + ".ts");
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  vm.runInNewContext(outputText, { exports, require(name) {
    assert.ok(name in mocks, "Unmocked " + name);
    return mocks[name];
  } }, { filename });
  return exports;
}

const model = moduleAt("entities/library/shelf");
const { updateShelf, readShelf, visitKey, clipLimit, visitLimit, clipKey } = model;
const { createShelfStore } = moduleAt("entities/library/shelfStore", { "./shelf": model });
const nextFrame = () => new Promise(resolve => setImmediate(resolve));
const data = { trackId: "sample_one", language: "ko", albumArt: "https://example.com/cover.jpeg", title: "예시", artists: ["예시 가수"] };
const clip = { ...data, kind: "line", text: "Walking", meaning: "걸으면서", line: 2, savedAt: 42 };
const open = (viewedAt, patch = {}) => ({ type: "open", visit: { ...data, viewedAt, ...patch } });
const move = (viewedAt, line) => ({ type: "position", key: visitKey(data), viewedAt, line });

test("a reopened edition wins over a late playback or generation callback", () => {
  const previous = updateShelf(readShelf(null), open(5, { line: 9, pending: true }));
  let shelf = updateShelf(previous, open(6));
  assert.equal(shelf.visits[0].line, 9);
  assert.equal(shelf.visits.length, 1);
  assert.equal(updateShelf(shelf, open(5, { line: 30 })), shelf);
  assert.equal(updateShelf(shelf, move(5, 22)), shelf);
  assert.equal(updateShelf(shelf, move(6, NaN)), shelf);
  shelf = updateShelf(shelf, move(6, 0));
  assert.equal(shelf.visits[0].line, 0);
  shelf = updateShelf(shelf, open(7, { language: "en" }));
  assert.equal(shelf.visits.length, 2);
  const restored = readShelf(JSON.stringify(shelf));
  assert.equal(restored.visits[1].line, 0);
  assert.equal(restored.visits[0].line, undefined);
  assert.equal(restored.visits[0].language, "en");
});

test("a new story does not inherit another edition's position, but completing the active one does", () => {
  const first = updateShelf(readShelf(null), open(100, { storyId: "first", line: 34 }));
  assert.equal(updateShelf(first, open(200, { storyId: "first" })).visits[0].line, 34);
  assert.equal(updateShelf(first, open(200, { storyId: "second" })).visits[0].line, undefined);
  assert.equal(updateShelf(first, open(300, { storyId: "second", line: 5 })).visits[0].line, 5);
  const pending = updateShelf(first, open(400, { pending: true }));
  assert.equal(pending.visits[0].line, undefined);
  const moved = updateShelf(pending, move(400, 7));
  assert.equal(updateShelf(moved, open(400, { storyId: "second" })).visits[0].line, 7);
});

test("history removal does not erase saved expressions or accept old positions", () => {
  let shelf = updateShelf(readShelf(null), open(100, { line: 11 }));
  shelf = updateShelf(shelf, { type: "toggle", clip });
  shelf = updateShelf(shelf, { type: "toggle", clip: { ...clip, kind: "word" } });
  const cleared = updateShelf(shelf, { type: "forget", key: visitKey(data) });
  assert.equal(cleared.visits.length, 0);
  assert.equal(updateShelf(cleared, move(100, 34)), cleared);
  const disabled = updateShelf(shelf, { type: "history", enabled: false });
  assert.equal(disabled.visits.length, 0);
  assert.equal(updateShelf(disabled, open(101)), disabled);
  assert.equal(disabled.clips.length, 2);
  const after = updateShelf(readShelf(JSON.stringify(disabled)), { type: "deleteClips", kind: "line" });
  assert.equal(after.remember, false);
  assert.equal(after.clips.length, 1);
  assert.equal(after.clips[0].kind, "word");
  assert.equal(updateShelf(after, { type: "toggle", clip: after.clips[0] }).clips.length, 0);
});

test("only safe artwork and bounded valid positions survive restore", () => {
  const raw = { remember: true, clips: [clip, {}, { ...clip, line: 300 }, { ...clip, kind: "other" }],
    visits: [null, { ...data, viewedAt: 1, albumArt: "data:image/png;base64,hidden", sessionKey: "private" },
      { ...data, viewedAt: 3, albumArt: "https://example.org/img?signature=hidden", line: -1 },
      { ...data, viewedAt: 4, trackId: "../private" }] };
  const restored = readShelf(JSON.stringify(raw));
  assert.equal(restored.clips.length, 1);
  assert.equal(restored.visits.length, 2);
  assert.equal(restored.visits[1].line, undefined);
  assert.equal(/hidden|private/.test(JSON.stringify(restored)), false);
  assert.equal(readShelf(JSON.stringify({ ...raw, remember: false })).visits.length, 0);
  assert.throws(() => readShelf("{"));
  assert.throws(() => readShelf("[]"));
});

test("recent songs roll over but a full clip collection never loses a saved entry", () => {
  let shelf = readShelf(null);
  for (let i = 0; i < visitLimit + 2; i++) shelf = updateShelf(shelf, open(i, { trackId: String(i) }));
  assert.equal(shelf.visits.length, visitLimit);
  assert.equal(shelf.visits.at(-1).trackId, "2");
  for (let i = 0; i < clipLimit; i++) shelf = updateShelf(shelf, { type: "toggle", clip: { ...clip, line: i } });
  const newcomer = { ...clip, text: "Another" };
  assert.equal(updateShelf(shelf, { type: "toggle", clip: newcomer }), shelf);
  const first = shelf.clips.at(-1);
  assert.equal(first.line, 0);
  assert.notEqual(clipKey(first), clipKey({ ...first, language: "en" }));
  assert.notEqual(clipKey(first), clipKey({ ...first, kind: "word" }));
  assert.equal(updateShelf(shelf, { type: "toggle", clip: first }).clips.length, clipLimit - 1);
});

test("a pending disk write cannot cross account boundaries or race the next restore", async () => {
  const records = new Map();
  const gate = Promise.withResolvers();
  const storage = {
    async getItem(key) { return records.get(key) ?? null; },
    async setItem(key, body) { await gate.promise; records.set(key, body); },
  };
  const first = createShelfStore("alice", storage);
  const unmount = first.mount();
  assert.equal(first.dispatch(open(0)), false);
  await nextFrame();
  assert.ok(first.dispatch(open(1)));
  assert.ok(first.dispatch(move(1, 15)));
  unmount();
  assert.equal(first.dispatch(open(2)), false);
  const next = createShelfStore("bob", storage);
  const same = createShelfStore("alice", storage);
  next.mount();
  same.mount();
  await nextFrame();
  assert.equal(same.snapshot().ready, false);
  gate.resolve();
  await nextFrame();
  assert.equal(same.snapshot().shelf.visits[0].line, 15);
  assert.equal(next.snapshot().shelf.visits.length, 0);
  assert.equal(next.snapshot().ready, true);
  assert.equal(records.size, 1);
});

test("a damaged store is not overwritten and failed saves can be retried", async () => {
  let raw = "{bad";
  let fail = true;
  const storage = {
    async getItem() { return raw; },
    async setItem(_key, body) { if (fail) throw new Error("storage full"); raw = body; },
  };
  const store = createShelfStore("alice", storage);
  store.mount();
  await nextFrame();
  assert.ok(store.snapshot().error);
  assert.equal(store.dispatch(open(1)), false);
  assert.equal(raw, "{bad");
  raw = null;
  store.retry();
  await nextFrame();
  assert.ok(store.dispatch(open(2)));
  await nextFrame();
  assert.ok(store.snapshot().savingFailed);
  fail = false;
  store.retry();
  await nextFrame();
  assert.equal(store.snapshot().savingFailed, false);
  assert.equal(readShelf(raw).visits[0].viewedAt, 2);
});

test("confirmed reset only replaces the same unreadable shelf and leaves history off", async () => {
  const key = "lymo-shelf-v1:alice";
  const records = new Map([[key, "{broken"], ["lymo-shelf-v1:bob", "unrelated"]]);
  const storage = {
    async getItem(k) { return records.get(k) ?? null; },
    async setItem(k, body) { records.set(k, body); },
  };
  const store = createShelfStore("alice", storage);
  const unmount = store.mount();
  await nextFrame();
  assert.equal(store.snapshot().corrupt, true);
  assert.equal(store.snapshot().ready, false);
  assert.equal(records.get(key), "{broken");
  records.set(key, "still unreadable");
  store.resetCorrupt();
  await nextFrame();
  assert.equal(store.snapshot().corrupt, true);
  assert.equal(records.get(key), "still unreadable");
  store.resetCorrupt();
  await nextFrame();
  assert.equal(store.snapshot().ready, true);
  assert.equal(store.snapshot().corrupt, false);
  assert.equal(store.snapshot().shelf.remember, false);
  assert.equal(readShelf(records.get(key)).remember, false);
  assert.equal(store.dispatch(open(1)), false);
  assert.ok(store.dispatch({ type: "toggle", clip }));
  await nextFrame();
  assert.equal(readShelf(records.get(key)).clips.length, 1);
  unmount();
  store.resetCorrupt();
  assert.equal(records.get("lymo-shelf-v1:bob"), "unrelated");
});

test("a read outage, repaired file or old account cannot trigger an in-app reset", async () => {
  let raw = "[";
  let offline = true;
  let writes = 0;
  const storage = {
    async getItem() { if (offline) throw new Error("unavailable"); return raw; },
    async setItem() { writes++; },
  };
  const store = createShelfStore("alice", storage);
  const unmount = store.mount();
  await nextFrame();
  assert.equal(store.snapshot().error, true);
  assert.equal(store.snapshot().corrupt, false);
  store.resetCorrupt();
  offline = false;
  store.retry();
  await nextFrame();
  assert.equal(store.snapshot().corrupt, true);
  raw = JSON.stringify(updateShelf(readShelf(null), open(5)));
  store.resetCorrupt();
  await nextFrame();
  assert.equal(store.snapshot().shelf.visits[0].viewedAt, 5);
  unmount();
  raw = "[";
  const other = createShelfStore("alice", storage);
  const close = other.mount();
  await nextFrame();
  close();
  other.resetCorrupt();
  await nextFrame();
  assert.equal(raw, "[");
  assert.equal(writes, 0);
});

test("returning to the intro clears the prior line without deleting the visit", () => {
  const first = updateShelf(readShelf(null), open(100, { line: 22 }));
  assert.equal(updateShelf(first, move(101, null)), first);
  const intro = updateShelf(first, move(100, null));
  assert.equal(readShelf(JSON.stringify(intro)).visits[0].line, undefined);
  assert.equal(intro.visits[0].viewedAt, 100);
  assert.equal(updateShelf(intro, move(100, null)), intro);
  assert.equal(updateShelf(intro, open(200)).visits[0].line, undefined);
});

test("only a previously enabled activity counter includes an example opened before app startup", async () => {
  const week = moduleAt("entities/activity/week");
  for (const enabled of [true, false]) {
    const saved = [];
    const read = Promise.withResolvers();
    const store = moduleAt("entities/activity/activityStore", {
      "./week": week,
      react: { useSyncExternalStore: (_, get) => get() },
      "@react-native-async-storage/async-storage": {
        default: { getItem: () => read.promise, setItem: async (_, value) => saved.push(JSON.parse(value)) },
      },
    });
    store.localActivity("example");
    store.visit();
    store.localActivity("open");
    assert.equal(saved.length, 0);
    read.resolve(enabled ? JSON.stringify({ enabled, days: [] }) : null);
    await nextFrame();
    assert.equal(saved.length, enabled ? 1 : 0);
    if (enabled) {
      const result = saved[0].days[0];
      assert.equal(result.visits, 1);
      assert.equal(result.examples, 1);
      assert.equal(result.opens, 1);
    } else {
      store.useLocalActivity().change(true);
      await nextFrame();
      assert.equal(saved[0].days[0].examples, 0);
    }
  }
});

test("startup counters keep their local date if the opt-in load crosses midnight", async () => {
  let day = 99;
  let saved;
  const read = Promise.withResolvers();
  const store = moduleAt("entities/activity/activityStore", {
    "./week": { ...moduleAt("entities/activity/week"), calendarDay: () => day },
    react: {},
    "@react-native-async-storage/async-storage": {
      default: { getItem: () => read.promise, setItem: async (_, value) => { saved = JSON.parse(value); } },
    },
  });
  store.localActivity("example");
  store.visit();
  day++;
  store.localActivity("open");
  read.resolve('{"enabled":true,"days":[]}');
  await nextFrame();
  assert.deepEqual(saved.days.map(d => [d.day, d.visits, d.examples, d.opens]), [[99, 1, 1, 0], [100, 0, 0, 1]]);
});

test("reading preferences migrate and never hide both texts", () => {
  const { readStoredSetting } = moduleAt("entities/setting/utils/parseSettingJSON");
  const { default: save } = moduleAt("entities/setting/utils/convertSettingToJSON");
  const { toggleText, readingStyle } = moduleAt("entities/setting/utils/reading");
  const current = readStoredSetting('{"language":"en","sync":{"abc":200}}');
  assert.equal(current.readingMode, "interpret");
  assert.equal(current.autoFollow, true);
  assert.equal(current.sync.get("abc"), 200);
  const onlyTranslation = toggleText(current, "showOriginal");
  assert.equal(onlyTranslation.showOriginal, false);
  const onlyOriginal = toggleText(onlyTranslation, "showTranslation");
  assert.equal(onlyOriginal.showOriginal, true);
  assert.equal(onlyOriginal.showTranslation, false);
  const bytes = JSON.stringify(save({ ...onlyOriginal, textSize: "largest", readingMode: "learn", autoFollow: false }));
  const next = readStoredSetting(bytes);
  assert.equal(next.showOriginal, true);
  assert.equal(next.readingMode, "learn");
  assert.equal(next.textSize, "largest");
  assert.equal(next.autoFollow, false);
  const broken = readStoredSetting('{"readingMode":"unknown","showOriginal":false,"showTranslation":false}');
  assert.ok(broken.showOriginal);
  assert.ok(readingStyle("large").sentence.fontSize > readingStyle("regular").sentence.fontSize);
  assert.ok(readingStyle("largest").note.fontSize > readingStyle("large").note.fontSize);
});

test("a saved item opens its own language and position, including zero, without sharing the lyrics", () => {
  const routes = [];
  const { openEntry, sampleId } = moduleAt("entities/library/openEntry", {
    "expo-router": { router: { push: route => routes.push(route) } },
  });
  const { readingLine } = moduleAt("features/player/utils/readingLine");
  openEntry({ ...clip, language: "en", line: 0 });
  openEntry({ ...clip, trackId: sampleId });
  assert.deepEqual(JSON.parse(JSON.stringify(routes[0])), {
    pathname: "/player", params: { trackId: clip.trackId, language: "en", line: "0" },
  });
  assert.equal(routes[1].pathname, "/sample");
  assert.equal(readingLine("0"), 0);
  assert.equal(readingLine("299"), 299);
  for (const value of ["+2", "1.3", "3e1", "2\n", ["5"], 8, "-1", "300", "Infinity", "000"]) {
    assert.equal(readingLine(value), undefined);
  }
});

test("suggested device searches are bounded and consumed exactly once", () => {
  const { takeSuggestion, suggestSearch } = moduleAt("features/search/searchDraft");
  suggestSearch("노래", "예시 가수");
  assert.equal(takeSuggestion(), "노래 예시 가수");
  assert.equal(takeSuggestion(), undefined);
  suggestSearch("x".repeat(130));
  assert.equal(takeSuggestion().length, 120);
});

test("favorites and restored visits open the exact translation, even with duplicate editions", () => {
  const opened = [];
  const { openEntry } = moduleAt("entities/library/openEntry", { "expo-router": { router: { push: location => opened.push(location) } } });
  const favorite = { ...data, storyId: "second-ko" };
  openEntry(favorite);
  assert.equal(opened[0].params.storyId, favorite.storyId);
  const restored = readShelf(JSON.stringify(updateShelf(readShelf(null), open(1, { storyId: "second-ko", line: 5 }))));
  openEntry(restored.visits[0]);
  assert.equal(opened[1].params.line, "5");
  assert.equal(opened[1].params.storyId, "second-ko");
  assert.equal(updateShelf(restored, open(3, { storyId: "../wrong-path" })).visits[0].storyId, undefined);
});

test("a line saved before translation can still be removed after a partial update", () => {
  const shelf = updateShelf(readShelf(null), { type: "toggle", clip: { ...clip, meaning: "" } });
  const saved = model.findBookmark(shelf.clips, clip);
  assert.equal(saved, shelf.clips[0]);
  assert.equal(updateShelf(shelf, { type: "removeClip", clip: saved }).clips.length, 0);
  for (const change of [{ text: "Revised" }, { language: "en" }, { trackId: "other" },
    { line: 1 }, { kind: "word" }, { storyId: "another" }]) {
    assert.equal(model.findBookmark(shelf.clips, { ...clip, ...change }), undefined);
  }
  const old = { ...clip, meaning: "Older version" };
  assert.equal(model.findBookmark([old], clip), undefined);
  assert.equal(model.findBookmark([...shelf.clips, clip], clip), clip);
});

test("lines saved before generation keep their original text and acquire a matching translation", () => {
  const old = updateShelf(readShelf(null), { type: "toggle", clip: { ...clip, meaning: "" } });
  const finish = { type: "resolve", card: { ...data, storyId: "saved-1" },
    lines: [{}, {}, { text: clip.text, translation: "걸으면서" }] };
  assert.equal(updateShelf(old, { ...finish, lines: [{}, {}, { text: "Different" }] }), old);
  assert.equal(updateShelf(old, { ...finish, card: { ...finish.card, language: "en" } }), old);
  const next = updateShelf(old, finish);
  assert.equal(next.clips[0].storyId, "saved-1");
  assert.equal(next.clips[0].meaning, "걸으면서");
  assert.equal(updateShelf(next, finish), next);
  const another = updateShelf(next, { type: "toggle", clip: { ...clip, storyId: "other" } });
  assert.equal(another.clips.length, 2);
  assert.equal(readShelf(JSON.stringify(another)).clips[1].storyId, "saved-1");
});

test("old saved meanings only bind to the matching edition and unresolved duplicates fold into it", () => {
  const finish = { type: "resolve", card: { ...data, storyId: "saved-1" },
    lines: [{}, {}, { text: clip.text, translation: "다른 번역", wordNotes: [{ word: "Walking", note: "다른 뜻" }] }] };
  let shelf = updateShelf(readShelf(null), { type: "toggle", clip });
  shelf = updateShelf(shelf, { type: "toggle", clip: { ...clip, kind: "word" } });
  assert.equal(updateShelf(shelf, finish), shelf);
  finish.lines[2].translation = clip.meaning;
  finish.lines[2].wordNotes[0].note = clip.meaning;
  shelf = updateShelf(shelf, finish);
  assert.equal(shelf.clips.length, 2);
  assert.ok(shelf.clips.every(item => item.storyId === "saved-1"));
  shelf = updateShelf(shelf, { type: "toggle", clip: { ...clip, meaning: "" } });
  assert.equal(shelf.clips.length, 3);
  const merged = updateShelf(shelf, finish);
  assert.equal(merged.clips.length, 2);
  assert.ok(merged.clips.every(item => item.storyId === "saved-1" && item.meaning === clip.meaning));
});

test("the font notices shown in the app include each family’s full original license", () => {
  const dir = path.resolve(__dirname, "../../apps/frontend/assets/fonts");
  const licenses = JSON.parse(fs.readFileSync(path.join(dir, "licenses.json")));
  assert.equal(licenses.length, 3);
  for (const { name, license } of licenses) {
    const original = fs.readFileSync(path.join(dir, name.replaceAll(" ", "") + "-OFL.txt"), "utf8");
    assert.equal(original.trim(), license);
    assert.match(license, /SIL OPEN FONT LICENSE/);
  }
});

test("resolving a previously saved translation keeps different revisions and removes exact duplicates only", () => {
  const older = { ...clip, meaning: "예전 번역", storyId: "saved-1" };
  const current = { ...clip, savedAt: 125 };
  const pending = { ...current, meaning: "", savedAt: 162 };
  const old = readShelf(JSON.stringify({ visits: [], clips: [pending, current, older] }));
  const finish = { type: "resolve", card: { ...data, storyId: "saved-1" },
    lines: [{}, {}, { text: current.text, translation: current.meaning }] };
  const next = updateShelf(old, finish);
  assert.equal(next.clips.length, 2);
  assert.equal(next.clips[0].meaning, current.meaning);
  assert.equal(next.clips[1].meaning, older.meaning);
  assert.equal(new Set(next.clips.map(clipKey)).size, 2);
  assert.equal(updateShelf(next, { type: "removeClip", clip: pending }), next);
  const removed = updateShelf(next, { type: "removeClip", clip: next.clips[0] });
  assert.equal(removed.clips.length, 1);
  assert.equal(updateShelf(removed, { type: "removeClip", clip: next.clips[0] }), removed);
});

const { availableCards, startRound, answerCard } = moduleAt("entities/library/review");

test("review includes only the selected notes with an answer and keeps its originals intact", () => {
  const a = Object.freeze({ ...clip, kind: "word", text: "walk", meaning: "걷다" });
  const b = Object.freeze({ ...clip, kind: "word", text: "walk", meaning: "산책" });
  const cards = availableCards([data, a, { ...clip, meaning: " " }, b, { ...data, viewedAt: 1 }]);
  assert.deepEqual(Array.from(cards), [a, b]);
  let state = startRound(Object.freeze(cards));
  assert.equal(answerCard(state, "again"), state);
  assert.equal(answerCard(state, "remembered"), state);
  state = answerCard(state, "show");
  assert.equal(answerCard(state, "repeat"), state);
  state = answerCard(state, "again");
  assert.equal(state.revealed, false);
  assert.equal(state.index, 1);
  assert.equal(answerCard(state, "again"), state);
  state = answerCard(answerCard(state, "show"), "remembered");
  assert.equal(state.index, 2);
  assert.equal(answerCard(state, "show"), state);
  state = answerCard(state, "repeat");
  assert.deepEqual(Array.from(state.cards), [a]);
  assert.equal(state.index, 0);
  assert.equal(state.again.length, 0);
  assert.equal(state.revealed, false);
});

test("a completed round can be started again without deleting known cards", () => {
  let state = startRound([clip]);
  state = answerCard(answerCard(state, "show"), "remembered");
  assert.equal(state.index, 1);
  assert.equal(state.again.length, 0);
  const replay = answerCard(state, "repeat");
  assert.equal(replay.cards[0], clip);
  assert.equal(replay.index, 0);
  assert.equal(replay.revealed, false);
});
