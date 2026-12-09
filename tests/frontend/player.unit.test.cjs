const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");

function loadExports(relativePath, globals = {}) {
  const filename = path.join(__dirname, "../../apps/frontend/src", relativePath);
  const source = fs.readFileSync(filename, "utf-8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  const exports = {};
  vm.runInNewContext(outputText, { exports, ...globals }, { filename });
  return exports;
}

function loadUtility(relativePath, globals) {
  return loadExports(relativePath, globals).default;
}

const groupLyrics = loadUtility("entities/player/utils/groupLyricsIntoSections.ts");
const lyrics = [
  { text: "first line", start: 0, end: 2 },
  { text: "second line", start: 4, end: 6 },
  { text: "third line", start: 6, end: 8 },
];

test("keeps every word note on a lyric line", () => {
  const wordNotes = [
    { lyricIndex: 1, word: "second", note: "first note" },
    { lyricIndex: 1, word: "line", note: "second note" },
  ];

  const [section] = groupLyrics({ lyrics, wordNotes });
  assert.deepEqual(Array.from(section.lyrics[1].wordNotes), wordNotes);
  assert.equal(section.lyrics[0].end, 2);
  assert.equal(section.lyrics[1].start, 4);
});

test("recovers old invalid boundaries without dropping or repeating lyrics", () => {
  const result = groupLyrics({
    lyrics,
    sectionBreaks: [1, 0, 1, 1.2, -1, 2],
    lyricTranslations: ["하나", null, "셋"],
    sectionNotes: ["둘째 줄 해설", "첫째 줄 해설", null, null, null, null, "셋째 줄 해설"],
  });

  assert.deepEqual(Array.from(result, (section) => section.lyrics.length), [1, 1, 1]);
  assert.deepEqual(Array.from(result, (section) => section.lyrics[0].text), lyrics.map((line) => line.text));
  assert.equal(result[2].lyrics[0].translation, "셋");
  assert.deepEqual(Array.from(result, (section) => section.note), [
    "첫째 줄 해설", "둘째 줄 해설", "셋째 줄 해설",
  ]);
});

test("days below one year never format as zero years", () => {
  const now = Date.UTC(2026, 11, 9);
  class FixedDate extends Date {
    constructor(...arguments_) {
      super(...(arguments_.length > 0 ? arguments_ : [now]));
    }
  }

  const formatRelativeTime = loadUtility("shared/utils/formatRelativeTime.ts", { Date: FixedDate });
  const past = (days) => new Date(now - days * 24 * 60 * 60 * 1000).toISOString();

  assert.equal(formatRelativeTime(past(362)), "12달");
  assert.equal(formatRelativeTime(past(365)), "1년");
});

test("legacy app settings retain the language and sync offsets on restore", () => {
  const parse = loadUtility("entities/setting/utils/parseSettingJSON.ts");
  const settings = parse({
    language: "en",
    showSectionNotes: false,
    sync: { oldTrack: -100 },
    insightConsent: true,
  });

  assert.equal(settings.language, "en");
  assert.equal(settings.showSectionNotes, false);
  assert.equal(settings.sync.get("oldTrack"), -100);
  assert.equal(settings.insightConsent, undefined);
});

test("a stream error releases a pending update and can be cleaned up", async () => {
  const { createStreamChannel } = loadExports("shared/utils/createStreamChannel.ts");
  const channel = createStreamChannel();
  const iterator = channel.iterator();
  const pending = iterator.next();

  channel.fail(new Error("permission denied"));
  await assert.rejects(pending, /permission denied/);
  channel.close();
  assert.equal((await iterator.next()).done, true);
});

test("a cancelled stream releases a pending update without a synthetic result", async () => {
  const { createStreamChannel } = loadExports("shared/utils/createStreamChannel.ts");
  const channel = createStreamChannel();
  const pending = channel.iterator().next();

  channel.close();
  const result = await pending;
  assert.equal(result.done, true);
  assert.equal(result.value, undefined);
});

function fakeAppState() {
  const listeners = new Set();
  const state = {
    currentState: "background",
    addEventListener(event, listener) {
      assert.equal(event, "change");
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    },
    changeTo(next) {
      state.currentState = next;
      for (const listener of listeners) listener(next);
    },
  };
  const { runWhenForeground } = loadExports("shared/utils/appForeground.ts", {
    require: () => ({ AppState: state }),
  });
  return { state, listeners, runWhenForeground };
}

test("device lookups and story creation wait until the app is foregrounded", async () => {
  const { state, listeners, runWhenForeground } = fakeAppState();
  const { signal } = new AbortController();
  let started = 0;
  const request = runWhenForeground(signal, async () => ++started);

  assert.equal(started, 0);
  state.changeTo("active");
  state.changeTo("background");
  await Promise.resolve();
  assert.equal(started, 0);

  state.changeTo("active");
  assert.equal(await request, 1);
  assert.equal(listeners.size, 0);
});

test("an abandoned background request never starts on return", async () => {
  const { state, listeners, runWhenForeground } = fakeAppState();
  const controller = new AbortController();
  let started = false;
  const request = runWhenForeground(controller.signal, async () => {
    started = true;
  });

  controller.abort();
  await assert.rejects(request, /취소/);
  state.changeTo("active");
  assert.equal(started, false);
  assert.equal(listeners.size, 0);
});

test("briefly missing media clears the display while preserving the user's sync choice", async () => {
  const valid = {
    hasSession: true,
    sessionKey: "first",
    title: " First ",
    artist: "Artist",
    durationInMs: 120_000,
  };
  let preference = true;
  let media;
  let listener;
  let cleanup;
  const hooks = loadExports("entities/deviceMedia/hooks/useSyncDeviceMedia.ts", {
    require(name) {
      if (name === "react") return { useEffect: (start) => { cleanup = start(); } };
      if (name === "@tanstack/react-query") return { useQueryClient: () => ({}) };
      if (name === "@/shared/models/syncStore") {
        return { useSyncStore: () => ({ setIsSynced: (value) => { preference = value; } }) };
      }
      if (name === "@/entities/deviceMedia/models/deviceMediaStore") {
        return {
          useDeviceMediaStore: () => ({
            setData: (value) => { media = value; },
            setObservationError: () => {},
            setObserving: () => {},
            observationAttempt: 0,
          }),
        };
      }
      if (name === "modules/media-notification-listener") {
        return {
          default: {
            addListener: (_event, callback) => {
              listener = callback;
              return { remove: () => {} };
            },
            getCurrentMediaSession: () => valid,
            startObservingMediaSession: async () => {},
            stopObservingMediaSession: () => {},
          },
        };
      }
      assert.equal(name, "./useCheckNotificationListenerPermission");
      return { default: () => true };
    },
  });

  hooks.default();
  await new Promise(setImmediate);
  assert.equal(media.title, "First");
  listener({ hasSession: false });
  assert.equal(media, null);
  assert.equal(preference, true);
  listener({ ...valid, title: "Next", sessionKey: "next" });
  assert.equal(media.sessionKey, "next");
  assert.equal(preference, true);
  cleanup();
});

function createQueueHarness() {
  let time = 0;
  let id = 0;
  let items = [];
  const timers = new Map();
  const math = Object.create(Math);
  math.random = () => 0;
  const queueModule = loadExports("entities/reaction/utils/createEmojiQueue.ts", {
    Math: math,
    setTimeout(callback, delay) {
      timers.set(++id, { callback, due: time + delay });
      return id;
    },
    clearTimeout(timer) {
      timers.delete(timer);
    },
  });
  const queue = queueModule.default((next) => { items = next; }, () => String(++id));
  queue.start();

  function advance(milliseconds) {
    const target = time + milliseconds;
    for (;;) {
      const pending = [...timers].sort(([, first], [, second]) => first.due - second.due)[0];
      if (!pending || pending[1].due > target) break;
      const [timer, { callback, due }] = pending;
      time = due;
      timers.delete(timer);
      callback();
    }
    time = target;
  }

  return { queue, timers, advance, items: () => Array.from(items, (item) => item.emoji) };
}

test("bucket changes keep existing animations and allow a late accepted reaction exactly once", () => {
  const { queue, advance, items } = createQueueHarness();

  queue.addBucket("0", { "🔥": 1 });
  advance(0);
  advance(3500);
  queue.addBucket("1", { "👏": 1 });
  queue.addBucket("0", { "🔥": 2 });
  queue.addBucket("0", { "🔥": 2 });
  advance(0);

  assert.deepEqual(items(), ["🔥", "👏", "🔥"]);
  advance(500);
  assert.deepEqual(items(), ["👏", "🔥"]);
  advance(3500);
  assert.deepEqual(items(), []);
});

test("seeking or leaving cancels timers and ignores a late reaction for the old playback", () => {
  const { queue, timers, advance, items } = createQueueHarness();
  queue.addBucket("0", { "🔥": 1 });
  queue.stop();
  queue.addBucket("0", { "🔥": 2 });

  assert.equal(timers.size, 0);
  advance(5000);
  assert.deepEqual(items(), []);
});

test("only valid HTTPS sources remain attached to their own claim", () => {
  const display = loadUtility("entities/player/utils/getDisplayableGroundedFacts.ts");
  const result = display([
    { claim: "사실 A", sources: [
      { url: "https://Example.com/record", title: "자료 A" },
      { url: "https://Example.com/record" },
      { url: "https://example.com@bad.example/path" },
      { url: "http://example.com" },
    ] },
    { claim: "사실 B", sources: [{ url: "HTTPS://service.example/path" }] },
    { claim: "사실 C", sources: [
      { url: "https://example.com\\@bad.example/path" },
      { url: "https://example.com:99999" },
      { url: "javascript:alert(1)" },
      { url: "//example.com" },
    ] },
  ]);

  assert.deepEqual(Array.from(result, ({ claim }) => claim), ["사실 A", "사실 B"]);
  assert.equal(result[0].sources.length, 1);
  assert.equal(result[0].sources[0].hostname, "example.com");
  assert.equal(result[0].sources[0].url, "https://Example.com/record");
  assert.equal(result[1].sources[0].url, "https://service.example/path");
  assert.equal(display(undefined).length, 0);
});

test("section sources follow the saved note index even when old boundaries are reordered", () => {
  const [first, second] = groupLyrics({
    lyrics,
    sectionBreaks: [1, 0],
    sectionNotes: ["둘째 문단", "첫째 문단"],
    sectionFacts: [
      { sectionIndex: 0, claim: "둘째 사실", sources: [{ url: "https://example.com/2" }] },
      { sectionIndex: 1, claim: "첫째 사실", sources: [{ url: "https://example.com/1" }] },
    ],
  });
  assert.equal(first.note, "첫째 문단");
  assert.equal(first.facts[0].claim, "첫째 사실");
  assert.equal(second.note, "둘째 문단");
  assert.equal(second.facts[0].claim, "둘째 사실");
});

function loadHomeConnect(frequency, insightConsent = false, ready = true) {
  const events = [];
  let setting = { notificationFrequency: frequency, insightConsent };
  const element = (type, props) => ({ type, props });
  const { default: HomeTop } = loadExports("features/home/components/HomeTop.tsx", {
    require(name) {
      switch (name) {
        case "react/jsx-runtime":
          return { jsx: element, jsxs: element };
        case "react":
          return { useRef: (value) => ({ current: value }) };
        case "expo-router":
          return { router: { push: (location) => events.push(location.pathname) } };
        case "modules/media-insight-service":
          return { default: { requestPostNotificationPermission: () => events.push("permission") } };
        case "@/entities/deviceMedia/hooks/useCheckNotificationListenerPermission":
          return { default: () => true };
        case "@/entities/deviceMedia/models/deviceMediaStore":
          return { useDeviceMediaStore: () => ({ deviceMedia: { title: "Song" } }) };
        case "@/entities/setting/models/settingStore":
          return {
            useSettingStore: () => ({
              setting,
              ready,
              updateSetting: (apply) => { setting = apply(setting); },
            }),
          };
        case "@/shared/models/syncStore":
          return { useSyncStore: () => ({ setIsSynced: (value) => events.push(value) }) };
        default:
          return { default: name };
      }
    },
  });

  function render() {
    const [media, , sheet] = HomeTop().props.children;
    sheet.props.modalRef.current = { present: () => events.push("present") };
    return { connect: media.props.onConnect, disabled: media.props.connectDisabled, choose: sheet.props.onChoice };
  }

  return {
    ...render(),
    events,
    setting: () => setting,
    hydrate() {
      ready = true;
      return render();
    },
  };
}

test("declining optional notifications completes the first connection without another tap", () => {
  const home = loadHomeConnect(undefined);

  assert.deepEqual(home.events, []);
  home.connect();
  assert.deepEqual(home.events, ["present"]);
  home.choose(false);
  home.choose(false);
  assert.deepEqual(home.events, ["present", true, "/player"]);
  assert.equal(home.setting().notificationFrequency, "never");
  assert.equal(home.setting().insightConsent, false);
});

test("existing notification choices never reopen the prompt when connecting", () => {
  for (const [frequency, consent] of [["never", false], ["normal", true]]) {
    const home = loadHomeConnect(frequency, consent);
    home.connect();
    assert.deepEqual(home.events, [true, "/player"]);
    assert.equal(home.setting().notificationFrequency, frequency);
    assert.equal(home.setting().insightConsent, consent);
  }
});

test("a full overlay defers the next bucket until slots open, without marking it shown twice", () => {
  const { queue, advance, items } = createQueueHarness();
  queue.addBucket("0", { "🔥": 50 });
  advance(3999);
  assert.equal(items().length, 50);

  queue.addBucket("1", { "👏": 2 });
  queue.addBucket("1", { "👏": 2 });
  advance(0);
  assert.deepEqual(items(), Array(50).fill("🔥"));

  advance(1);
  assert.deepEqual(items(), ["👏", "👏"]);
  queue.addBucket("1", { "👏": 2 });
  advance(0);
  assert.deepEqual(items(), ["👏", "👏"]);
});

test("floods leave the timer count bounded and discarded overflow can be offered again", () => {
  const { queue, advance, items, timers } = createQueueHarness();
  queue.addBucket("0", { "🔥": 50 });
  advance(0);

  for (let index = 1; index < 30; index++) {
    queue.addBucket(String(index), { "👏": 50 });
  }
  assert.equal(timers.size, 150);

  queue.addBucket("30", { "🎉": 1 });
  advance(12000);
  assert.deepEqual(items(), []);
  queue.addBucket("30", { "🎉": 1 });
  advance(0);
  assert.deepEqual(items(), ["🎉"]);
});

test("a detected device song waits for restored settings before offering the first connection", () => {
  const home = loadHomeConnect(undefined, false, false);
  assert.equal(home.disabled, true);
  home.connect();
  assert.deepEqual(home.events, []);

  const hydrated = home.hydrate();
  assert.equal(hydrated.disabled, false);
  hydrated.connect();
  assert.deepEqual(home.events, ["present"]);
  hydrated.choose(false);
  assert.deepEqual(home.events, ["present", true, "/player"]);
});
