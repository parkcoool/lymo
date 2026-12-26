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

test("Android notification links keep the chosen track and never initiate device matching", () => {
  const { redirectSystemPath: route } = loadExports("app/+native-intent.tsx");
  const player = "/player?source=notification&trackId=choice-32_B";
  for (const initial of [true, false]) {
    for (const path of ["lymoapp://player?source=notification&trackId=choice-32_B",
      "lymoapp:///player?trackId=choice-32_B&source=notification", "/player?trackId=choice-32_B"]) {
      assert.equal(route({ path, initial }), player);
    }
    for (const path of ["lymoapp://player?source=device", "/player?trackId=x&trackId=y",
      "/player?trackId=x&source=device", "/player?trackId=%", "lymoapp://search?q=word",
      "/player?trackId=" + "a".repeat(129), "lymoapp://player?" + "x".repeat(600),
      "https://example.com/player?trackId=x", "/not-found", "/player?source=notification"]) {
      assert.equal(route({ path, initial }), "/");
    }
    assert.equal(route({ path: "lymoapp://sample", initial }), "/sample");
    assert.equal(route({ path: "lymoapp:///setting/insight", initial }), "/setting/insight");
  }
});

test("player errors prefer a useful next action and never display provider text", () => {
  class KnownError extends Error { constructor(code) { super("private"); this.code = code; } }
  const { playerProblem, generationProblem } = loadExports("features/player/utils/playerError.ts", {
    require: name => { assert.equal(name, "@/shared/errors/KnownError"); return { default: KnownError }; },
  });
  const missing = playerProblem(new KnownError("TRACK_NOT_FOUND"));
  assert.equal(missing.searchFirst, true);
  assert.match(missing.detail, /제목/);
  assert.match(generationProblem(new KnownError("EXTERNAL_LYRICS_NOT_FOUND")).message, /시간 정보가 없는/);
  for (const code of ["LYRICS_TOO_LONG", "LYRICS_PROVIDER_NOT_FOUND", "LYRICS_NOT_FOUND"]) {
    assert.equal(generationProblem(new KnownError(code)).searchFirst, true);
  }
  for (const type of ["해석", "곡"]) {
    const malformed = generationProblem(new Error("저장된 " + type + "을 불러오지 못했어요."));
    assert.equal(malformed.searchFirst, false);
    assert.match(malformed.message, /읽지 못했어요/);
  }
  assert.equal(generationProblem(new KnownError("AI_GENERATION_FAILED")).searchFirst, false);
  const network = playerProblem({ code: "firestore/unavailable", message: "private" });
  assert.equal(!!network.searchFirst, false);
  assert.match(network.detail, /인터넷/);
  for (const message of ["private", "저장된 설정을 private", "해석 요청 상태를 private"]) {
    assert.doesNotMatch(generationProblem(new Error(message)).message, /private/);
  }
});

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
  let foreground = true;
  let cancelled;
  let media;
  let listener;
  let cleanup;
  const hooks = loadExports("entities/deviceMedia/hooks/useSyncDeviceMedia.ts", {
    require(name) {
      if (name === "react") return {
        useEffect: (start) => { cleanup = start(); },
        useSyncExternalStore: (_, current) => current(),
      };
      if (name === "@/shared/utils/appForeground") return { isAppInForeground: () => foreground };
      if (name === "@tanstack/react-query") return {
        useQueryClient: () => ({ cancelQueries: ({ queryKey }) => { cancelled = queryKey[0]; } }),
      };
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
  foreground = false;
  cleanup();
  hooks.default();
  assert.equal(cancelled, "retrieve-track");
  listener({ hasSession: false });
  assert.equal(media.sessionKey, "next");
  foreground = true;
  hooks.default();
  await new Promise(setImmediate);
  listener({ ...valid, manualOnly: true });
  assert.equal(media.manualOnly, true);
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

test("a library edition waits for its own source before exposing lines from the track", () => {
  const track = { id: "track", data: { lyrics: { none: [{ text: "other edition" }] } } };
  let selected = "english-story";
  let story;
  const Manual = loadUtility("features/player/components/PlayerPage/FromManual.tsx", {
    require(name) {
      switch (name) {
        case "react/jsx-runtime": return { jsx: (type, props) => ({ type, props }) };
        case "expo-router": return { useLocalSearchParams: () => ({ language: "en", storyId: selected, line: "3" }) };
        case "@tanstack/react-query": return { useQuery: () => ({ data: track }) };
        case "@/entities/setting/models/settingStore": return { useSettingStore: () => ({ setting: { language: "ko" } }) };
        case "@/entities/story/hooks/useStoryQuery": return { default: ({ storyId }) => {
          assert.equal(storyId, selected);
          return { data: story };
        } };
        case "@/features/player/utils/readingLine": return loadExports("features/player/utils/readingLine.ts");
        case "@/shared/hooks/usePlayerQueriesEnabled": return { default: () => true };
        default: return { default: name };
      }
    },
  });
  const render = () => Manual({ trackId: track.id });
  assert.equal(render().props.track, undefined);
  story = { id: selected, data: { lyricsProvider: "lrclib" } };
  const ready = render();
  assert.equal(ready.props.track, track);
  assert.equal(ready.props.savedStory, story);
  assert.equal(ready.props.initialLine, 3);
  story = undefined;
  selected = undefined;
  assert.equal(render().props.track, track, "ordinary track loads can still display the original first");
});

test("a failed search refresh keeps the list and offers a working retry", async () => {
  const items = [{ source: "saved", trackId: "1", timed: true }];
  let retries = 0;
  const results = { data: { items }, isError: true, isFetching: false, refetch: async () => {
    retries++;
    return { data: { items } };
  } };
  const element = (type, props) => ({ type, props });
  const Search = loadUtility("features/search/SearchPage.tsx", {
    require(name) {
      switch (name) {
        case "react/jsx-runtime": return { jsx: element, jsxs: element };
        case "react": return {
          useState: v => [v === "" ? "Rain" : v, () => {}],
          useRef: v => ({ current: v }), useCallback: fn => fn, useEffect() {},
        };
        case "react-native": return { StyleSheet: { create: v => v }, FlatList: "List", Keyboard: { dismiss() {} } };
        case "expo-router": return { useFocusEffect() {} };
        case "@tanstack/react-query": return { useQuery: () => results };
        case "@/core/functions": return { callable: () => () => {} };
        case "@/entities/activity/activityStore": return { localActivity() {} };
        case "@/entities/auth/model/userStore": return { useUserStore: () => ({ user: { uid: "test" } }) };
        case "@/shared/hooks/usePlayerQueriesEnabled": return { default: () => true };
        case "@/shared/constants/colors": return { colors: {} };
        case "@/shared/constants/type": return { face: {} };
        default: return { default: name };
      }
    },
  });
  const list = () => Search().props.children.find(node => node?.type === "List").props;
  const header = list().ListHeaderComponent;
  assert.equal(list().data, items);
  assert.match(JSON.stringify(header), /이전 결과/);
  header.props.children[0].props.onPress();
  await Promise.resolve();
  assert.equal(retries, 1);
  results.isFetching = true;
  assert.doesNotMatch(JSON.stringify(list().ListHeaderComponent), /이전 결과/);
  results.isError = results.isFetching = false;
  assert.doesNotMatch(JSON.stringify(list().ListHeaderComponent), /다시 검색/);
});

function loadHomeConnect(frequency, insightConsent = false, ready = true, observationError = false) {
  const events = [];
  let setting = { notificationFrequency: frequency, insightConsent };
  const element = (type, props) => ({ type, props });
  const { default: HomeTop } = loadExports("features/home/components/HomeTop.tsx", {
    require(name) {
      switch (name) {
        case "react/jsx-runtime":
          return { jsx: element, jsxs: element };
        case "react":
          return {
            useRef: (value) => ({ current: value }),
            useState: (value) => [value, next => { if (next) events.push("present"); }],
          };
        case "expo-router":
          return { router: { push: (location) => events.push(location.pathname) } };
        case "modules/media-insight-service":
          return { default: { requestPostNotificationPermission: () => events.push("permission") } };
        case "@/entities/activity/activityStore":
          return { localActivity: (event) => assert.equal(event, "connect") };
        case "@/entities/deviceMedia/hooks/useCheckNotificationListenerPermission":
          return { default: () => true };
        case "@/entities/deviceMedia/models/deviceMediaStore":
          return { useDeviceMediaStore: () => ({ observationError, deviceMedia: observationError ? undefined : { title: "Song" } }) };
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
    const [media, resume, , sheet] = HomeTop({ children: "resume" }).props.children;
    assert.equal(resume, "resume");
    return { resume, connect: media.props.onConnect, disabled: media.props.connectDisabled, choose: sheet.props.onChoice };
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

test("device observation errors leave the manual reading shortcut accessible", () => {
  const home = loadHomeConnect(undefined, false, true, true);
  assert.equal(home.resume, "resume");
  assert.equal(home.connect, undefined);
});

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

test("dismissing an optional alert prompt does not accept, refuse permanently or open the player", () => {
  const home = loadHomeConnect(undefined);
  home.connect();
  home.choose();
  home.choose(true);
  assert.deepEqual(home.events, ["present"]);
  assert.equal(home.setting().notificationFrequency, undefined);
  home.connect();
  home.choose(true);
  assert.deepEqual(home.events, ["present", "present", true, "/player", "permission"]);
  assert.equal(home.setting().insightConsent, true);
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

test("overview and positional lyric translations become readable independently of section notes", () => {
  const { getStoryPresentation, mergeStoryProgress, normalizeIndexedStrings } =
    loadExports("entities/story/utils/storyPresentation.ts");

  const id = "story";
  const overview = {
    id,
    status: "IN_PROGRESS",
    readyFields: { overview: true },
    data: {
      overview: "검증된 곡 소개",
      generation: { overview: { groundedFacts: [{ claim: "사실", sources: [{ url: "https://example.com" }] }] } },
    },
  };
  const first = getStoryPresentation(null, overview, true);
  assert.equal(first.overviewReady, true);
  assert.equal(first.translationsReady, false);
  assert.equal(first.sectionNotesStatus, "IN_PROGRESS");
  assert.equal(first.story.data.generation.overview.groundedFacts[0].claim, "사실");

  const translation = {
    id,
    status: "IN_PROGRESS",
    readyFields: { lyricTranslations: true },
    data: { lyricTranslations: normalizeIndexedStrings({ 1: "두 번째 줄", 3: "네 번째 줄" }, true, 5) },
  };
  const combined = getStoryPresentation(null, mergeStoryProgress(overview, translation), true);
  assert.equal(combined.story.data.overview, "검증된 곡 소개");
  assert.equal(combined.translationsReady, true);
  assert.equal(combined.sectionNotesStatus, "IN_PROGRESS");
  assert.deepEqual(Array.from(combined.story.data.lyricTranslations), [null, "두 번째 줄", null, "네 번째 줄", null]);

  const translationsFirst = getStoryPresentation(null, translation, true);
  assert.equal(translationsFirst.overviewReady, false);
  assert.equal(translationsFirst.translationsReady, true);
  assert.equal(translationsFirst.hasReadableResult, true);
  assert.deepEqual(Array.from(normalizeIndexedStrings(undefined, true, 3)), [null, null, null]);
  assert.equal(normalizeIndexedStrings(undefined, false, 3), undefined);
});

test("a failed section stage restores saved reading and can change only the section during retry", () => {
  const { getStoryPresentation } = loadExports("entities/story/utils/storyPresentation.ts");
  const saved = {
    id: "saved-story",
    data: {
      overview: "기존 소개",
      lyricTranslations: ["번역", null, "끝"],
      sectionNotesStatus: "FAILED",
      sectionNotesAttempt: "7e53ac0d-5adc-44f4-9b52-4e94b256577e",
      stats: { favoriteCount: 4, viewCount: 12 },
    },
  };

  const reentered = getStoryPresentation(saved, null, false);
  assert.equal(reentered.hasReadableResult, true);
  assert.equal(reentered.isStored, true);
  assert.equal(reentered.sectionNotesStatus, "FAILED");
  assert.equal(reentered.story.data.sectionNotesAttempt, saved.data.sectionNotesAttempt);
  assert.equal(getStoryPresentation(saved, null, true).sectionNotesStatus, "IN_PROGRESS");

  const notesPreview = {
    id: saved.id,
    status: "IN_PROGRESS",
    readyFields: { sectionNotes: true },
    data: { sectionNotes: ["새 해설"], lyricTranslations: [], overview: "옛 미리보기" },
  };
  const underway = getStoryPresentation(saved, notesPreview, true);
  assert.equal(underway.story.data.overview, "기존 소개");
  assert.deepEqual(underway.story.data.lyricTranslations, ["번역", null, "끝"]);
  assert.deepEqual(underway.story.data.sectionNotes, ["새 해설"]);
  assert.equal(underway.sectionNotesStatus, "READY");

  const recovered = getStoryPresentation({ ...saved, data: { ...saved.data, sectionNotesStatus: "READY" } }, null, false);
  assert.equal(recovered.story.id, saved.id);
  assert.equal(recovered.sectionNotesStatus, "READY");

  const legacy = getStoryPresentation({ id: "legacy", data: { overview: "구형 해석" } }, null, false);
  assert.equal(legacy.overviewReady, true);
  assert.equal(legacy.translationsReady, true);
  assert.equal(legacy.sectionNotesStatus, "READY");
});

test("the partial-failure screen checks progress on reentry and retries only notes with its saved token", async () => {
  const { getStoryPresentation } = loadExports("entities/story/utils/storyPresentation.ts");
  const sent = [];
  let subscribed;
  const element = (type, props) => ({ type, props });
  const { default: StoryRequest } = loadExports("features/player/components/PlayerPage/StoryRequest.tsx", {
    require(name) {
      switch (name) {
        case "react/jsx-runtime":
          return { jsx: element, jsxs: element };
        case "@/entities/auth/model/userStore":
          return { useUserStore: () => ({ user: { uid: "viewer" } }) };
        case "@/entities/setting/models/settingStore":
          return { useSettingStore: () => ({ setting: { language: "ko" } }) };
        case "@/entities/story/hooks/useRequestStoryQuery":
          return {
            default: (_track, _language, _uid, attach) => {
              subscribed = attach;
              return { retry: async (request) => sent.push(request) };
            },
          };
        case "@/entities/story/utils/storyPresentation":
          return { getStoryPresentation };
        default:
          return { default: name };
      }
    },
  });

  const sectionNotesAttempt = "7e53ac0d-5adc-44f4-9b52-4e94b256577e";
  const view = StoryRequest({
    track: { id: "track", data: { lyrics: { lrclib: lyrics } } },
    savedStory: { id: "stored", data: { overview: "소개", sectionNotesStatus: "FAILED", sectionNotesAttempt } },
  });

  assert.equal(subscribed, true);
  assert.equal(view.props.story.data.overview, "소개");
  assert.equal(view.props.generation.sectionNotesStatus, "FAILED");
  assert.equal(sent.length, 0);

  await view.props.generation.retrySectionNotes();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].mode, "sectionNotes");
  assert.equal(sent[0].attempt, sectionNotesAttempt);

  const noLines = { id: "old", data: { lyrics: { lrclib: [] } } };
  for (const stored of [null, { id: "old-story", data: { overview: "곡 소개", sectionNotesStatus: "FAILED" } }]) {
    const empty = StoryRequest({ track: noLines, savedStory: stored });
    assert.equal(subscribed, false);
    assert.equal(empty.props.generation, undefined);
    assert.equal(empty.props.overviewReady, true);
    assert.equal(empty.props.story?.data.overview, stored?.data.overview);
  }
});

test("the new preview keeps a facts-only overview while accepting legacy preview fields", () => {
  const { getStoryPresentation, getStoryPreview } = loadExports("entities/story/utils/storyPresentation.ts");
  const generation = { overview: { groundedFacts: [{ claim: "외부 사실", sources: [{ url: "https://example.com" }] }] } };
  const modern = getStoryPreview({
    storyId: "story",
    status: "IN_PROGRESS",
    overviewFull: "출처와 함께 검증된 곡 소개",
    sectionNotes: ["가사만 설명"],
    sectionNotesFull: { 1: "출처를 붙인 두 번째 문단의 해설" },
    sectionBreaks: [0],
    readyFields: { overview: true, sectionBreaks: true, sectionNotes: true },
    generation,
  });

  const factsOnly = getStoryPresentation(null, modern, true);
  assert.equal(factsOnly.overviewReady, true);
  assert.equal(factsOnly.sectionNotesStatus, "READY");
  assert.equal(factsOnly.story.data.overview, "출처와 함께 검증된 곡 소개");
  assert.equal(factsOnly.story.data.generation, generation);
  assert.deepEqual(Array.from(modern.data.sectionNotes), [null, "출처를 붙인 두 번째 문단의 해설"]);

  const legacy = getStoryPreview({
    storyId: "story",
    status: "IN_PROGRESS",
    overview: "구형 곡 소개",
    sectionNotes: ["구형 문단 해설"],
  });
  assert.equal(legacy.data.overview, "구형 곡 소개");
  assert.deepEqual(Array.from(legacy.data.sectionNotes), ["구형 문단 해설"]);
});

test("damaged preferences do not block startup or restore consent from JSON", () => {
  const { readStoredSetting } = loadExports("entities/setting/utils/parseSettingJSON.ts");
  for (const raw of [null, "", "{broken", "true", "null", "[]"]) {
    const settings = readStoredSetting(raw);
    assert.equal(settings.language, "ko");
    assert.equal(settings.showSectionNotes, true);
    assert.equal(settings.sync.size, 0);
    assert.equal(settings.insightConsent, undefined);
  }
  const settings = readStoredSetting(JSON.stringify({
    language: "en", showSectionNotes: "false", insightConsent: true, notificationFrequency: "always",
    sync: { first: 100, second: -10_000, third: 10_000, wrong: "20", huge: -10_001, empty: null },
  }));
  assert.equal(settings.language, "en");
  assert.equal(settings.showSectionNotes, true);
  assert.deepEqual(Array.from(settings.sync.keys()), ["first", "second", "third"]);
  assert.equal(settings.insightConsent, undefined);
  assert.equal(settings.notificationFrequency, undefined);
  assert.equal(readStoredSetting('{"sync":{"overflow":1e400}}').sync.size, 0);
});

test("home skips damaged summaries but distinguishes a failed list from an empty one", () => {
  const readCards = loadUtility("entities/home/api/readTrackCards.ts", {
    require: () => require("../../apps/functions/lib/packages/schemas/src/doc.js"),
  });
  const broken = { id: "bad", data: () => ({ title: {}, artists: 2, albumArt: false }) };
  const ok = { id: "ok", data: () => ({ title: "Demo", artists: ["A"], albumArt: "", unused: 2 }) };
  const cards = readCards([broken, ok]);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].id, "ok");
  assert.equal(cards[0].unused, undefined);
  assert.equal(readCards([]).length, 0);
  assert.throws(() => readCards([broken]), /곡 목록/);
});

test("player validation errors stay short and never include document contents", () => {
  const { readStory, readTrack } = loadExports("entities/story/apis/readPlayerDocument.ts", {
    require: () => require("../../apps/functions/lib/packages/schemas/src/doc.js"),
  });
  assert.throws(() => readTrack({ title: "private" }), { message: "저장된 곡을 불러오지 못했어요." });
  assert.throws(() => readStory({ stats: {} }), { message: "저장된 해석을 불러오지 못했어요." });
});

test("a story completed offscreen records one view when the player becomes active", () => {
  const refs = [];
  const sent = [];
  let active = false;
  let uid = "a";
  let options, cursor, deps;
  const mutate = (input) => { sent.push(input); };
  const useIncreaseViews = loadUtility("features/player/hooks/useIncreaseViews.ts", {
    require(name) {
      switch (name) {
        case "react":
          return {
            useRef(value) { return refs[cursor++] ??= { current: value }; },
            useEffect(effect, next) {
              if (!deps || deps.some((value, index) => value !== next[index])) effect();
              deps = next;
            },
          };
        case "@tanstack/react-query": return { useMutation(opts) { options = opts; return { mutate }; } };
        case "@/core/functions": return { userMutation: () => () => {} };
        case "@/entities/auth/model/userStore": return { useUserStore: () => ({ user: { uid } }) };
        case "@/shared/hooks/usePlayerQueriesEnabled": return { default: () => active };
        default: return { default: () => {} };
      }
    },
  });
  function render() { cursor = 0; useIncreaseViews("story"); }
  render();
  assert.equal(sent.length, 0);
  active = true;
  render();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].uid, "a");
  options.onSuccess({ viewCount: 1 }, sent[0], null, { client: {} });
  options.onSettled(null, null, sent[0]);
  active = false;
  render();
  active = true;
  render();
  assert.equal(sent.length, 1);
  uid = "b";
  render();
  assert.equal(sent.at(1).uid, "b");
});

function favoriteRecovery(getDocFromServer) {
  const { QueryClient } = require("@tanstack/react-query");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const queryKey = ["favorite", "story", "user"];
  const storyKey = ["story", "song", "ko"];
  const updateStats = loadUtility("entities/story/utils/updateCachedStoryStats.ts");
  const queryFn = loadUtility("entities/player/apis/getFavorite.ts", {
    require(name) {
      switch (name) {
        case "@react-native-firebase/firestore":
          return {
            doc: (_db, ...parts) => parts.join("/"),
            getDoc: () => assert.fail("Recovery must never read the offline cache"),
            getDocFromServer,
          };
        case "@/core/auth": return { default: { currentUser: { uid: "user" } } };
        case "@/entities/story/utils/updateCachedStoryStats": return { default: updateStats };
        default: return {};
      }
    },
  });
  client.setQueryData(storyKey, { id: "story", data: { stats: { favoriteCount: 1, viewCount: 7 } } });
  client.setQueryData(queryKey, true);
  return {
    client, queryKey,
    refetch: () => client.fetchQuery({ queryKey, queryFn }),
    stats: () => client.getQueryData(storyKey).data.stats,
  };
}

test("a cancelled favorite recovery cannot overwrite a newer successful write", async () => {
  const delayed = Promise.withResolvers();
  const { client, queryKey, refetch, stats } = favoriteRecovery(async (path) =>
    path === "stories/story" ? delayed.promise : { exists: () => false });
  await client.invalidateQueries({ queryKey });
  const pending = refetch().catch((error) => error);
  await client.cancelQueries({ queryKey, exact: true });
  client.setQueryData(queryKey, true);
  delayed.resolve({ data: () => ({ stats: { favoriteCount: 0 } }) });
  await pending;
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(client.getQueryData(queryKey), true);
  assert.equal(stats().favoriteCount, 1);
  client.clear();
});

test("offline favorite recovery preserves confirmed stats and rechecks both values on reconnect", async () => {
  let online = false;
  const { client, queryKey, refetch, stats } = favoriteRecovery(async (path) => {
    if (!online) throw new Error("offline");
    if (path === "stories/story") return { data: () => ({ stats: { favoriteCount: 0 } }) };
    return { exists: () => false };
  });
  await client.invalidateQueries({ queryKey });
  await assert.rejects(refetch(), /offline/);
  assert.equal(stats().favoriteCount, 1);
  assert.equal(client.getQueryState(queryKey).isInvalidated, true);
  online = true;
  assert.equal(await refetch(), false);
  assert.equal(stats().favoriteCount, 0);
  assert.equal(stats().viewCount, 7);
  assert.equal(client.getQueryState(queryKey).isInvalidated, false);
  client.clear();
});

test("the installed player reads an opening without marking other work or views complete", () => {
  const { getStoryPresentation, getStoryPreview, mergeStoryProgress } =
    loadExports("entities/story/utils/storyPresentation.ts");
  const input = { storyId: "story", status: "IN_PROGRESS", overview: "한 문장으로 읽는 노래의 감정이에요." };
  const first = getStoryPreview(input, 3);
  const screen = getStoryPresentation(null, first, true);
  assert.equal(screen.hasReadableResult, true);
  assert.equal(screen.overviewReady, true);
  assert.equal(screen.isStored, false);
  assert.equal(screen.translationsReady, false);
  assert.equal(screen.story.data.overview, input.overview);
  assert.equal(screen.openingVisible, true);
  const next = mergeStoryProgress(first, getStoryPreview({ ...input, overview: undefined, sectionBreaks: [1] }));
  assert.equal(getStoryPresentation(null, next, true).story.data.overview, input.overview);
  const full = mergeStoryProgress(next,
    getStoryPreview({ ...input, overviewFull: "상세 개요", readyFields: { overview: true } }));
  assert.equal(getStoryPresentation(null, full, true).story.data.overview, "상세 개요");
  assert.equal(getStoryPresentation(null, full, true).openingVisible, false);
  assert.equal(getStoryPresentation(full, undefined, false).openingVisible, false);
});

test("reports pin a published output across preview replacement and a section-only retry", () => {
  const { getStoryPresentation, getStoryPreview, reportVersion } = loadExports("entities/story/utils/storyPresentation.ts");
  const input = { storyId: "same", status: "IN_PROGRESS", overview: "first", review: { openingVersion: "first" } };
  const stored = { id: "same", data: { updatedAt: "saved", overview: "saved overview" } };
  const initial = getStoryPreview(input, 2, "request");
  const opening = reportVersion(initial.data, false, true);
  assert.deepEqual({ ...opening }, { stage: "opening", version: "first", requestId: "request" });
  assert.equal(reportVersion(initial.data, false, true, 1), undefined);
  const draft = getStoryPreview({ ...input, review: { ...input.review, previewVersion: "preview" },
    readyFields: { sectionNotes: true }, sectionNotes: ["new"] }, 2, "request");
  const updated = getStoryPresentation(stored, draft, true);
  assert.equal(updated.isStored, true);
  assert.deepEqual({ ...reportVersion(updated.story.data, true, false) },
    { stage: "preview", version: "preview", requestId: "request" });
  assert.deepEqual({ ...reportVersion(stored.data, true, false) }, { stage: "saved", version: "saved" });
  assert.equal(reportVersion(getStoryPreview(input, 2).data, false, true), undefined);
  assert.equal(reportVersion(getStoryPreview({ ...input, review: undefined }, 2, "retry").data, false, true), undefined);
  assert.equal(opening.version, "first");
});

test("preview reports follow the shown generation and a published line, never stale drafts", () => {
  const { mergeStoryProgress, getStoryPreview, reportVersion } = loadExports("entities/story/utils/storyPresentation.ts");
  const base = { status: "IN_PROGRESS", storyId: "id" };
  const previous = getStoryPreview({ ...base, overview: "old",
    readyFields: { overview: true }, lyricTranslations: { 1: "old" },
    review: { previewVersion: "old", lineMask: "01" } }, 2, "r");
  const fresh = getStoryPreview({ ...base, review: { previewVersion: "new", lineMask: "10" },
    lyricTranslations: { 0: "new" } }, 2, "r");
  const merged = mergeStoryProgress(previous, fresh);
  assert.equal(merged.data.overview, undefined);
  assert.equal(merged.readyFields?.overview, undefined);
  assert.equal(mergeStoryProgress(previous, getStoryPreview(base, 2, "r")).data.lyricTranslations, undefined);
  assert.equal(reportVersion(merged.data, false, true), undefined);
  assert.equal(reportVersion(merged.data, false, false, 1), undefined);
  assert.equal(reportVersion({ ...merged.data, updatedAt: "old" }, true, false, 1), undefined);
  assert.equal(reportVersion({ ...merged.data, review: { previewVersion: "new" } }, true, false, 0), undefined);
  assert.equal(reportVersion(merged.data, false, false, 0).version, "new");
  assert.equal(reportVersion(previous.data, false, false, 0), undefined);
  assert.equal(reportVersion(previous.data, false, false, 1).version, "old");
});

const readUpdate = loadUtility("entities/story/apis/readStoryUpdate.ts", {
  require: () => require("../../apps/functions/lib/packages/schemas/src/rtdb.js"),
});
const request = { ownerUid: "reader", language: "ko", trackId: "walk" };
const queued = {
  ...request, status: "PENDING", storyId: "walk-ko", userId: "bot", userName: "__BOT__",
  lyricsProvider: "lrclib", stats: { favoriteCount: 0, viewCount: 0 }, updatedAt: new Date(0).toISOString(),
  overview: "강물에 잠시 걱정을 맡기는 마음이에요.",
};

test("a queued opening is readable immediately without completing the worker's stages", () => {
  const update = readUpdate({ ...queued, readyFields: { overview: true }, sectionNotesStatus: "READY" }, request);
  assert.equal(update.status, "IN_PROGRESS");
  assert.equal(update.overview, queued.overview);
  assert.equal(update.sectionNotesStatus, "IN_PROGRESS");
  assert.equal(update.readyFields, undefined);
  assert.equal(queued.status, "PENDING");
});

test("incomplete, stale, retried, or unrelated queued messages never become a preview", () => {
  assert.equal(readUpdate(null, request), undefined);
  assert.equal(readUpdate({ ...queued, ownerUid: "other" }, request), undefined);
  for (const change of [
    { userId: "other" }, { storyId: "" }, { overview: " " }, { overview: 42 }, { stats: undefined },
    { language: "en" }, { trackId: "different" }, { retrySectionNotes: true }, { overview: undefined },
  ]) {
    const update = readUpdate({ ...queued, ...change }, request);
    assert.equal(update.status, "PENDING");
    assert.equal(update.overview, undefined);
  }
});

test("a normal worker event still publishes the full overview and the final receipt", () => {
  const full = readUpdate({ ...queued, status: "IN_PROGRESS", overviewFull: "더 긴 개요", readyFields: { overview: true } }, request);
  assert.equal(full.overviewFull, "더 긴 개요");
  assert.equal(full.readyFields.overview, true);
  const final = readUpdate({ ...queued, status: "FINISHED" }, request);
  assert.equal(final.storyId, queued.storyId);
  assert.equal(final.status, "FINISHED");
  assert.equal(final.overview, undefined);
});

// Run the hook with a fake list and the Node test clock. Each render retains
// refs, state, memoized callbacks and the previous cleanup for each effect.
function trackingPlayer(t, opening = "waiting", indices) {
  const hooks = [];
  const scrolls = [];
  let cursor;
  let index = 0;
  let view;
  let now = 0;
  let active = true;
  let covered = false;
  let windowFocused = true;
  let autoFollow;
  let playing = true;
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const changed = (old, next) => !old || next.some((value, i) => !Object.is(value, old[i]));
  const react = {
    useRef(value) { return hooks[cursor++] ??= { current: value }; },
    useState(value) {
      const state = react.useRef(value);
      return [state.current, next => { state.current = typeof next === "function" ? next(state.current) : next; }];
    },
    useCallback(fn, deps) {
      const memo = react.useRef();
      if (changed(memo.current?.deps, deps)) memo.current = { fn, deps };
      return memo.current.fn;
    },
    useEffect(effect, deps) {
      const old = hooks[cursor];
      if (changed(old?.deps, deps)) {
        old?.cleanup?.();
        hooks[cursor] = { deps, cleanup: effect() };
      }
      cursor++;
    },
  };
  const useTracking = loadUtility("features/player/hooks/useTracking.ts", {
    require(name) {
      if (name === "react") return react;
      if (name === "@/shared/hooks/useWindowFocus") return { default: () => windowFocused };
      if (name === "@/shared/hooks/usePlayerQueriesEnabled") return { default: () => active };
      throw new Error(name);
    },
    performance: { now: () => now }, setTimeout, clearTimeout,
  });
  function render() {
    cursor = 0;
    view = useTracking(index, opening, covered, false, indices, autoFollow, playing);
  }
  function unmount() { hooks.forEach(h => h.cleanup?.()); }
  render();
  view.listRef.current = {
    getLayout: () => ({}), scrollToIndex: target => scrolls.push(target.index),
    getAbsoluteLastScrollOffset: () => 200, getFirstItemOffset: () => 100,
  };
  view.handleViewableItemsChanged({ viewableItems: [{ index: 0 }] });
  render();
  return {
    scrolls, unmount, get view() { return view; },
    tick(ms) { now += ms; t.mock.timers.tick(ms); render(); },
    focus(focused) { active = focused; render(); },
    layout(next) { indices = next; render(); },
    prefer(value) { autoFollow = value; render(); },
    play(value) { playing = value; render(); },
    settings(open) { covered = open; render(); },
    windowFocus(value) { windowFocused = value; render(); },
    update(value, active = index) { opening = value; index = active; render(); },
  };
}

test("newly generated text stays in view for five seconds and follows the latest lyric afterwards", t => {
  const player = trackingPlayer(t);
  player.tick(3000);
  player.update("readable");
  player.tick(2000);
  player.update("none", 3); // completion does not interrupt or extend reading
  assert.equal(player.view.showMoveToCurrent, true);
  player.tick(2999);
  assert.deepEqual(player.scrolls, []);
  player.tick(1);
  assert.deepEqual(player.scrolls, [3]);
  assert.equal(player.view.showMoveToCurrent, false);
});

test("language changes clear the original story reference and use the current line if one is visible", () => {
  const { languageParams, readingLine, readingPosition } = loadExports("features/player/utils/readingLine.ts");
  assert.equal(readingPosition(undefined, -1, false, 0), undefined);
  assert.equal(readingPosition(0, -1, false, 0), 0);
  assert.equal(readingPosition(undefined, 2, false, 0), 2);
  assert.equal(readingPosition(undefined, -1, true, 0), 0);
  assert.equal(readingPosition(undefined, -1, true, 25), 25);
  for (const position of [undefined, 0, 121]) {
    const next = { language: "ko", storyId: "old-story", line: "17", ...languageParams("en", position) };
    assert.equal(next.language, "en");
    assert.equal(next.storyId, "");
    assert.equal(readingLine(next.line), position);
  }
});

test("turning follow back on after a drag returns to the current lyric once settings close", t => {
  const player = trackingPlayer(t, "none");
  player.prefer(true);
  player.tick(700);
  player.prefer(false);
  player.settings(true);
  player.view.handleDrag();
  player.update("none", 7);
  player.prefer(true);
  player.tick(15);
  assert.deepEqual(player.scrolls, [0]);
  player.settings(false);
  assert.deepEqual(player.scrolls, [0, 7]);
  player.unmount();
});

test("existing stories keep their 700ms follow behavior", t => {
  const player = trackingPlayer(t, "none");
  player.tick(699);
  assert.deepEqual(player.scrolls, []);
  player.tick(1);
  assert.deepEqual(player.scrolls, [0]);
  player.update("waiting", 1);
  assert.deepEqual(player.scrolls, [0, 1]);
});

test("the player scrolls to the lyric itself and counts neither tall annotations nor the bottom spacer", t => {
  const { readerItems } = loadExports("features/player/utils/readerItems.ts");
  const rows = [{ note: "long ".repeat(300) }, { note: null }, { note: "another note" }];
  const { items, indices } = readerItems(rows, true);
  assert.deepEqual(Array.from(indices), [1, 2, 4]);
  assert.deepEqual(Array.from(readerItems(rows, false).indices), [0, 1, 2]);
  assert.deepEqual(Array.from(readerItems([], true).items), []);
  const player = trackingPlayer(t, "none", indices);
  player.view.jumpToLine(0);
  player.view.jumpToLine(2);
  player.view.jumpToLine(3);
  assert.deepEqual(player.scrolls, [1, 4]);
  const visible = (...ids) => {
    player.view.handleViewableItemsChanged({ viewableItems: ids.map(index => ({ index, item: items[index] })) });
    player.tick(1);
  };
  visible(3);
  assert.equal(player.view.firstVisible, undefined);
  assert.equal(player.view.currentIsAbove, true);
  visible(3, 4, 5);
  assert.equal(player.view.firstVisible, 2);
  const offsets = [];
  player.view.listRef.current.scrollToIndex = ({ index, viewPosition }) => {
    player.scrolls.push(index);
    offsets.push(viewPosition);
  };
  player.view.handleDrag();
  player.layout([0, 1, 2]);
  assert.deepEqual(offsets, [0]);
  assert.equal(player.view.firstVisible, undefined);
  assert.deepEqual(player.scrolls, [1, 4, 2]);
  visible(1);
  assert.equal(player.view.firstVisible, 1);
  player.layout(indices);
  assert.equal(player.view.firstVisible, 0);
  player.unmount();
});

test("manual reading follows a remeasured note once and a drag cancels the second alignment", t => {
  const notes = [0, 1, 3, 4];
  const plain = [0, 1, 2, 3];
  const player = trackingPlayer(t, "none", notes);
  player.settings(true);
  const visible = (...ids) => {
    player.view.handleViewableItemsChanged({ viewableItems: ids.map(index => ({ index })) });
    player.tick(1);
  };
  visible(2, 3, 4);
  player.layout(plain);
  visible();
  visible(2, 3);
  player.tick(300);
  assert.deepEqual(player.scrolls, [2, 2]);
  // The list has yet to report the final range. Its last real first row
  // must survive a transient empty range when notes return.
  visible();
  player.layout(notes);
  assert.deepEqual(player.scrolls, [2, 2, 3]);
  player.view.handleDrag();
  player.tick(301);
  assert.deepEqual(player.scrolls, [2, 2, 3]);
  player.unmount();
});

test("a rapid hide and show keeps the original lyric across row renumbering and playback ticks", t => {
  const notes = [1, 2, 4, 6, 7];
  const player = trackingPlayer(t, "none", notes);
  player.settings(true);
  player.view.handleViewableItemsChanged({ viewableItems: [{ index: 3 }, { index: 4 }] });
  player.tick(1);
  player.layout([0, 1, 2, 3, 4]);
  player.layout(notes);
  player.update("none", 3);
  player.tick(300);
  assert.deepEqual(player.scrolls, [2, 4, 4]);
  player.view.handleViewableItemsChanged({ viewableItems: [{ index: 4 }, { index: 5 }] });
  player.tick(1);
  player.layout([0, 1, 2, 3, 4]);
  player.tick(300);
  assert.deepEqual(player.scrolls, [2, 4, 4, 2, 2]);
  player.unmount();
});

test("equivalent final story indices keep the pending manual measurement", t => {
  const player = trackingPlayer(t, "none", [0, 1, 2, 3]);
  player.settings(true);
  player.view.handleViewableItemsChanged({ viewableItems: [{ index: 2 }, { index: 3 }] });
  player.tick(1);
  player.view.listRef.current.getLayout = () => undefined;
  player.layout([1, 2, 4, 5]);
  player.tick(30);
  player.layout([1, 2, 4, 5]);
  player.view.listRef.current.getLayout = () => ({});
  player.tick(55);
  assert.deepEqual(player.scrolls, [4]);
  player.unmount();
});

test("the settling correction cannot outlive its layout when the new first lyric did not move", t => {
  const plain = [0, 1, 2, 3, 4, 5];
  const player = trackingPlayer(t, "none", plain);
  player.settings(true);
  player.view.handleViewableItemsChanged({ viewableItems: [{ index: 2 }, { index: 3 }] });
  player.tick(1);
  player.layout([0, 1, 3, 4, 5, 6]);
  player.view.handleViewableItemsChanged({ viewableItems: [{ index: 1 }, { index: 2 }, { index: 3 }] });
  player.tick(1);
  player.layout(plain);
  player.tick(400);
  assert.deepEqual(player.scrolls, [3]);
  player.unmount();
});

test("reading the intro after a fast fling never restores an old lyric", t => {
  const player = trackingPlayer(t, "none", [0, 1, 3, 4]);
  player.settings(true);
  player.view.handleViewableItemsChanged({ viewableItems: [{ index: 3 }, { index: 4 }] });
  player.tick(1);
  player.view.listRef.current.getAbsoluteLastScrollOffset = () => 0;
  player.view.handleViewableItemsChanged({ viewableItems: [] });
  player.tick(1);
  player.layout([0, 1, 2, 3]);
  player.tick(400);
  assert.deepEqual(player.scrolls, []);
  player.unmount();
});

test("opening settings stops playback retries before a pending line is measured", t => {
  const player = trackingPlayer(t, "none");
  player.view.listRef.current.getLayout = () => undefined;
  player.tick(701);
  assert.equal(player.view.following, true);
  player.settings(true);
  player.view.listRef.current.getLayout = () => ({});
  player.tick(100);
  assert.deepEqual(player.scrolls, []);
  player.settings(false);
  assert.deepEqual(player.scrolls, [0]);
  player.unmount();
});

test("wheel scrolling to the previous line replaces the old note anchor", t => {
  const notes = [0, 1, 3, 4];
  const player = trackingPlayer(t, "none", notes);
  player.settings(true);
  const visible = (...ids) => {
    player.view.handleViewableItemsChanged({ viewableItems: ids.map(index => ({ index })) });
    player.tick(1);
  };
  visible(2, 3, 4);
  player.layout([0, 1, 2, 3]);
  visible(2, 3);
  player.tick(300);
  visible(1, 2, 3);
  player.layout(notes);
  player.tick(300);
  assert.deepEqual(player.scrolls, [2, 2]);
  player.unmount();
});

test("a slow or unavailable opening cannot hold playback indefinitely", t => {
  const player = trackingPlayer(t);
  player.tick(9999);
  assert.deepEqual(player.scrolls, []);
  player.tick(1);
  assert.deepEqual(player.scrolls, [0]);
  player.update("readable", 2);
  assert.deepEqual(player.scrolls, [0, 2]);
});

test("expanding keeps the opening visible until a direct request to follow", t => {
  const player = trackingPlayer(t, "readable");
  player.tick(900);
  player.view.handleExpand();
  player.update("readable", 1);
  player.tick(20000);
  assert.deepEqual(player.scrolls, []);
  player.view.handleMoveToCurrent();
  player.tick(0);
  assert.deepEqual(player.scrolls, [1]);
});

test("manual scroll cancels an opening hold and unmount cancels a failed scroll retry", t => {
  const player = trackingPlayer(t);
  player.tick(1300);
  player.view.handleContactStart();
  player.view.handleDrag();
  player.update("readable", 2);
  player.view.handleContactEnd();
  player.tick(20000);
  assert.deepEqual(player.scrolls, []);
  player.view.handleMoveToCurrent();
  player.tick(0);
  player.view.listRef.current.getLayout = () => undefined;
  player.view.jumpToLine(3);
  player.view.listRef.current.getLayout = () => ({});
  player.unmount();
  t.mock.timers.tick(2000);
  assert.deepEqual(player.scrolls, [2]);
});

test("time spent offscreen does not consume the remaining reading time", t => {
  const player = trackingPlayer(t);
  player.tick(2000);
  player.update("readable");
  player.tick(1750);
  player.focus(false);
  player.tick(60000);
  player.update("none", 5);
  player.focus(true);
  player.tick(3249);
  assert.deepEqual(player.scrolls, []);
  player.tick(1);
  assert.deepEqual(player.scrolls, [5]);
});

test("an opening delivered in the background has a full five seconds on return", t => {
  const player = trackingPlayer(t);
  player.tick(800);
  player.focus(false);
  player.tick(20000);
  player.update("readable");
  player.tick(30000);
  player.focus(true);
  player.tick(4999);
  assert.deepEqual(player.scrolls, []);
  player.tick(1);
  assert.deepEqual(player.scrolls, [0]);
});

test("a paused song aligns initially, then leaves manual reading in place until the song resumes", t => {
  const player = trackingPlayer(t, "none");
  player.play(false);
  player.tick(700);
  assert.deepEqual(player.scrolls, [0]);
  player.view.handleDrag();
  player.tick(0);
  player.view.handleContactEnd();
  player.tick(0);
  player.tick(12_000);
  assert.deepEqual(player.scrolls, [0]);
  player.play(true);
  player.tick(699);
  player.play(false);
  player.tick(5000);
  assert.deepEqual(player.scrolls, [0]);
  player.play(true);
  player.tick(700);
  assert.deepEqual(player.scrolls, [0, 0]);
});

test("paused manual browsing only jumps on an explicit return when playback resumes off screen", t => {
  const player = trackingPlayer(t, "none");
  player.play(false);
  player.view.handleDrag();
  player.tick(0);
  player.update("none", 5);
  player.play(true);
  player.tick(1200);
  assert.deepEqual(player.scrolls, []);
  assert.equal(player.view.showMoveToCurrent, true);
  player.play(false);
  player.view.handleMoveToCurrent();
  player.tick(0);
  assert.deepEqual(player.scrolls, [5]);
});

test("a drag that starts before the first follow cancels its pending timer", t => {
  const player = trackingPlayer(t);
  player.tick(300);
  player.view.handleContactStart();
  player.view.handleDrag();
  player.tick(0);
  player.tick(2500);
  assert.deepEqual(player.scrolls, []);
  player.view.handleContactEnd();
  player.tick(0);
  player.tick(700);
  assert.deepEqual(player.scrolls, [0]);
});

test("opening a player sheet pauses reading without changing navigation focus", t => {
  const player = trackingPlayer(t);
  player.tick(1200);
  player.settings(true);
  player.update("readable");
  player.tick(15000);
  player.settings(false);
  player.tick(4999);
  assert.deepEqual(player.scrolls, []);
  player.tick(1);
  assert.deepEqual(player.scrolls, [0]);
});

test("loss of focus cancels an unfinished Android drag", t => {
  const player = trackingPlayer(t);
  player.view.handleContactStart();
  player.view.handleDrag();
  player.tick(0);
  player.focus(false);
  player.tick(10000);
  player.focus(true);
  player.tick(700);
  assert.deepEqual(player.scrolls, [0]);
});

test("a failed generation with no opening does not delay readable translations", t => {
  const player = trackingPlayer(t);
  player.tick(1100);
  player.update("unavailable");
  player.tick(0);
  assert.deepEqual(player.scrolls, [0]);
  player.update("waiting", 1);
  assert.deepEqual(player.scrolls, [0, 1]);
});

test("Android blur pauses reading while the route and app stay active", t => {
  const player = trackingPlayer(t, "readable");
  player.tick(2000);
  player.windowFocus(false);
  player.tick(30000);
  player.windowFocus(true);
  player.tick(2999);
  assert.deepEqual(player.scrolls, []);
  player.tick(1);
  assert.deepEqual(player.scrolls, [0]);
});

test("a long-held drag remains manual until a native end or cancellation arrives", t => {
  const player = trackingPlayer(t);
  player.view.handleContactStart();
  player.view.handleDrag();
  player.tick(0);
  player.tick(30000);
  assert.deepEqual(player.scrolls, []);
  player.view.handleContactEnd();
  player.tick(0);
  player.tick(700);
  assert.deepEqual(player.scrolls, [0]);
});

test("the app observes window blur and focus and removes both listeners", () => {
  const listeners = new Map();
  let focused, cleanup;
  const { useObserveWindowFocus } = loadExports("shared/hooks/useWindowFocus.ts", {
    require(name) {
      if (name === "react") return {
        createContext: value => value,
        useEffect: effect => { cleanup = effect(); },
        useState(initial) { focused = initial; return [focused, value => { focused = value; }]; },
      };
      return { AppState: { addEventListener(event, handler) {
        listeners.set(event, handler);
        return { remove() { listeners.delete(event); } };
      } } };
    },
  });
  assert.equal(useObserveWindowFocus(), true);
  listeners.get("blur")();
  assert.equal(focused, false);
  listeners.get("focus")();
  assert.equal(focused, true);
  cleanup();
  assert.equal(listeners.size, 0);
});

test("an Android cancel ahead of a delayed list drag does not block the next follow", t => {
  const player = trackingPlayer(t);
  player.tick(900);
  player.view.handleContactStart();
  player.tick(0);
  player.view.handleContactEnd();
  player.view.handleDrag();
  player.tick(0);
  player.tick(700);
  assert.deepEqual(player.scrolls, [0]);
});

test("a cancelled contact does not realign a followed lyric before the list drag arrives", t => {
  const player = trackingPlayer(t, "none");
  player.tick(700);
  assert.deepEqual(player.scrolls, [0]);
  player.view.handleContactStart();
  player.tick(40);
  player.view.handleContactEnd();
  player.tick(20);
  assert.deepEqual(player.scrolls, [0]);
  player.view.handleDrag();
  player.update("none", 4);
  player.tick(5000);
  assert.deepEqual(player.scrolls, [0]);
  assert.equal(player.view.showMoveToCurrent, true);
});

test("a tap without a drag does not restart the 700ms follow delay or realign the list", t => {
  const player = trackingPlayer(t, "none");
  player.tick(500);
  player.view.handleContactStart();
  player.tick(0);
  player.tick(100);
  player.view.handleContactEnd();
  player.tick(0);
  player.tick(100);
  assert.deepEqual(player.scrolls, [0]);
  player.update("none", 1);
  player.view.handleContactStart();
  player.tick(40);
  player.view.handleContactEnd();
  player.tick(20);
  assert.deepEqual(player.scrolls, [0, 1]);
});

test("a cancelled drag resets the initial timer even if there was no prior follow", t => {
  const player = trackingPlayer(t, "none");
  player.tick(500);
  player.view.handleContactStart();
  player.tick(100);
  player.view.handleContactEnd();
  player.tick(20);
  player.view.handleDrag();
  player.tick(0);
  player.tick(699);
  assert.deepEqual(player.scrolls, []);
  player.tick(1);
  assert.deepEqual(player.scrolls, [0]);
});

test("a contact arriving after the list drag keeps manual control until release", t => {
  const player = trackingPlayer(t, "none");
  player.tick(1000);
  player.view.handleDrag();
  player.tick(0);
  player.view.handleContactStart();
  player.tick(0);
  player.tick(5000);
  assert.deepEqual(player.scrolls, [0]);
  player.view.handleContactEnd();
  player.tick(0);
  player.tick(700);
  assert.deepEqual(player.scrolls, [0, 0]);
});

test("an asynchronous story lookup does not spend the five seconds reserved for a new opening", t => {
  const player = trackingPlayer(t, "lookup");
  player.tick(400);
  player.update("waiting");
  player.tick(2600);
  player.update("readable");
  player.tick(2000);
  player.update("none", 1);
  player.tick(2999);
  assert.deepEqual(player.scrolls, []);
  player.tick(1);
  assert.deepEqual(player.scrolls, [1]);
});

test("a stored story returned during lookup skips the generation hold", t => {
  const player = trackingPlayer(t, "lookup");
  player.tick(320);
  player.update("none");
  player.tick(379);
  assert.deepEqual(player.scrolls, []);
  player.tick(1);
  assert.deepEqual(player.scrolls, [0]);
});

test("opening halfway through a track follows an offscreen line unless the user browses away", t => {
  const player = trackingPlayer(t, "none");
  player.update("none", 72);
  player.tick(700);
  assert.deepEqual(player.scrolls, [72]);
  player.view.handleDrag();
  player.tick(2000);
  assert.deepEqual(player.scrolls, [72]);
});

test("album backdrops reuse a single-component sRGB sample and accept no file URIs", () => {
  const { coverTone, coverUri } = require("../../apps/frontend/src/shared/utils/coverTone.ts");
  assert.equal(coverTone("00TSUA"), "#ffffff");
  assert.equal(coverTone("004{b%"), "#2b4052");
  assert.equal(coverTone("000000"), "#000000");
  assert.equal(coverTone("00TI:j"), "#ff0000");
  for (const bad of [null, "xxTSUA", "00~~~!", "00~~~~", "00a"]) assert.equal(coverTone(bad), undefined);
  assert.equal(coverUri(" https://test.invalid/cover "), "https://test.invalid/cover");
  assert.equal(coverUri("data:image/webp;base64,AA"), "data:image/webp;base64,AA");
  for (const bad of ["http://test.invalid", "file:///a.png", "content://media", "asset:/a", "data:image/svg+xml;base64,AA"])
    assert.equal(coverUri(bad), undefined);
});

test("the timing scale clamps and round-trips each 100ms position, including fractional widths", () => {
  const { offsetAtPoint, positionForOffset } = require("../../apps/frontend/src/entities/setting/utils/offsetScale.ts");
  for (const width of [100, 230.4, 360]) {
    assert.equal(offsetAtPoint(-100, width), -10000);
    assert.equal(offsetAtPoint(width + 10, width), 10000);
    for (let ms = -10000; ms <= 10000; ms += 100) {
      assert.equal(offsetAtPoint(width * positionForOffset(ms), width), ms);
    }
  }
  assert.equal(offsetAtPoint(0, 0), undefined);
  assert.equal(offsetAtPoint(NaN, 340), undefined);
});

test("a timing gesture can return to its original value within one commit and ignores vertical swipes", () => {
  const captured = {};
  const fakeGesture = type => ({
    maxDeltaY(limit) { captured.maxY = limit; return this; },
    maxDeltaX() { return this; },
    activeOffsetX() { return this; },
    failOffsetY() { return this; },
    runOnJS() { return this; },
    onUpdate(fn) { captured.update = fn; return this; },
    onEnd(fn) { captured[type] = fn; return this; },
  });
  const jsx = (_type, props) => props;
  const Slider = loadUtility("entities/setting/ui/SyncSetting/Slider.tsx", {
    require(name) {
      if (name === "react") return {
        useLayoutEffect: fn => fn(), useMemo: fn => fn(), useRef: current => ({ current }), useState: () => [212, () => {}],
      };
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (name === "react-native") return { StyleSheet: { create: s => s } };
      if (name === "react-native-gesture-handler") return {
        Gesture: { Pan: () => fakeGesture("pan"), Tap: () => fakeGesture("tap"), Exclusive: () => ({}) },
      };
      if (name.endsWith("/offsetScale")) return require("../../apps/frontend/src/entities/setting/utils/offsetScale.ts");
      if (name.endsWith("/colors")) return { colors: {} };
      return { default: () => "" };
    },
  });
  const changes = [];
  Slider({ value: 0, onValueChange: value => changes.push(value) });
  captured.update({ x: 111 });
  captured.pan({ x: 106 });
  captured.tap({ x: 120 }, false);
  assert.deepEqual(changes, [500, 0]);
  assert.equal(captured.maxY, 10);
});
