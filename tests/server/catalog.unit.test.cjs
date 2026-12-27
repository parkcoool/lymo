const assert = require("node:assert/strict");
const { test } = require("node:test");
process.env.FUNCTIONS_EMULATOR = "true";
process.env.GCLOUD_PROJECT = "fixture-lymo";
process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:1";
const base = "../../apps/functions/lib/apps/functions/src/";
require(base + "config/firebase");
const { chooseDirectTrack, catalogChoices, fetchSelection, searchDirectTrack } =
  require(base + "integrations/lrclib/tools/searchLRCLib");
const { catalogTerms, catalogQuery, symbolKey } = require(base + "shared/tools/catalogTerms");
const { mergeResults } = require(base + "domains/track/catalog");
const { CatalogSearchInputSchema, CatalogSelectionSchema } =
  require("../../apps/functions/lib/packages/schemas/src/functions");
const sample = {
  id: 147, name: "비 오는 오후", artistName: "작은 우산", albumName: "어느 골목", duration: 178,
  syncedLyrics: "[00:09.12]가상의 비가 내려\n[00:13.00]지도가 젖어",
  plainLyrics: "가상의 비가 내려\n\n지도가 젖어",
};
const request = { title: sample.name, artist: sample.artistName, durationInSeconds: 178 };

test("only validated metadata leaves search, selection re-reads the exact provider id", async t => {
  const [choice] = catalogChoices([sample]);
  assert.equal(choice.timed, true);
  assert.equal(choice.selection.providerId, 147);
  assert.equal(JSON.stringify(choice).includes("젖어"), false);
  const network = t.mock.method(globalThis, "fetch", async url => {
    assert.equal(String(url), "https://lrclib.net/api/get/147");
    return Response.json(sample);
  });
  const { fingerprint } = choice.selection;
  assert.equal((await fetchSelection(147, fingerprint)).lyrics.length, 2);
  for (const change of [{ id: 133 }, { syncedLyrics: "[00:03]다른 시간" }, { duration: 124 }, { name: "다른 곡" },
    { artistName: "다른 사람" }, { syncedLyrics: null }]) {
    network.mock.mockImplementation(async () => Response.json({ ...sample, ...change }));
    assert.equal(await fetchSelection(147, fingerprint), null);
  }
  assert.equal(await fetchSelection(-4, "ignored"), null);
  assert.equal(network.mock.callCount(), 7);
});

test("plain-only results are readable, never auto-synchronized and never presented as timed", async t => {
  const item = { ...sample, syncedLyrics: null };
  assert.equal(chooseDirectTrack([item], request), null);
  const [choice] = catalogChoices([item]);
  assert.equal(choice.timed, false);
  t.mock.method(globalThis, "fetch", async () => Response.json(item));
  const match = await fetchSelection(item.id, choice.selection.fingerprint);
  assert.equal(match.fields.lyricsTiming, "plain");
  assert.equal(match.lyrics.length, 2);
  assert.equal(match.id, "plain-147");
  assert.equal(match.lyrics.every(line => line.start === 0 && line.end === 0), true);
});

test("catalog omits unavailable, overlong, bogus or non-selectable items", () => {
  const raw = [
    { id: 0 }, { id: undefined }, { instrumental: true }, { duration: 0.6 }, { duration: 3_601 },
    { syncedLyrics: "", plainLyrics: "x\n".repeat(301) }, { syncedLyrics: null, plainLyrics: " " },
    { syncedLyrics: null, plainLyrics: "x".repeat(18001) }, { name: "ab\nee" },
  ];
  assert.deepEqual(catalogChoices(raw.map(part => ({ ...sample, ...part }))), []);
  assert.throws(() => catalogChoices(Array(501).fill(sample)));
  assert.equal(catalogChoices(Array(30).fill(sample)).length, 20);
});

test("stored recordings come first, and timing, editions and duration remain distinct", () => {
  const [match] = catalogChoices([sample]);
  const saved = { ...match, source: "saved", trackId: "abc" };
  assert.deepEqual(mergeResults([saved], [match, match]), [saved, match]);
  const variants = catalogChoices([sample, { ...sample, id: 150, syncedLyrics: "[00:08]다른 가사" }]);
  assert.equal(mergeResults([saved], variants).length, 3);
  assert.equal(variants[1].firstLineAt, 8);
  assert.equal(variants[0].lineCount, 2);
  const selected = { ...saved, trackId: "choice-147-" + match.selection.fingerprint };
  assert.deepEqual(mergeResults([selected], variants), [selected, variants[1]]);
  assert.deepEqual(mergeResults([{ ...saved, trackId: "choice-147-other" }], [match]).length, 2);
});

test("automatic fallback reconciles featuring fields and punctuation, never guesses a different edition", () => {
  const credit = { ...request, title: request.title + " (feat. 해)", artist: "작은 우산" };
  const moved = { ...sample, artistName: "작은 우산 feat. 해" };
  assert.ok(chooseDirectTrack([moved], credit));
  assert.ok(chooseDirectTrack([{ ...sample, name: "비 오는 - 오후" }], request));
  assert.ok(chooseDirectTrack([{ ...sample, name: "虹のＡＢＣ" }], { ...request, title: "虹のABC" }));
  for (const wrong of [{ name: sample.name + " (Live)" }, { name: sample.name + " Remix" },
    { artistName: "작은 우산 feat. 별" }, { artistName: "해 feat. 작은 우산" }, { duration: 181 }]) {
    assert.equal(chooseDirectTrack([{ ...moved, ...wrong }], credit), null);
  }
});

test("conflicting timing results require manual selection", () => {
  const alternate = { ...sample, id: 148, syncedLyrics: "[00:10]다른 버전" };
  assert.equal(chooseDirectTrack([sample, alternate], request), null);
  assert.equal(chooseDirectTrack([{ ...sample, duration: 177 }, { ...sample, duration: 179 }], request), null);
});

test("a second provider spelling may resolve a featured credit without losing it", async t => {
  const credit = { ...request, title: request.title + " (feat. 해)" };
  const queries = [];
  t.mock.method(globalThis, "fetch", async url => {
    queries.push(url.searchParams.get("track_name"));
    return Response.json(queries.length === 1 ? [] : [sample, { ...sample, artistName: "작은 우산 feat. 해" }]);
  });
  assert.deepEqual((await searchDirectTrack(credit)).fields.artists, ["작은 우산 feat. 해"]);
  assert.deepEqual(queries, [credit.title, request.title]);
});

test("public search tokens are bounded and normalize case, width, spacing and Hangul", () => {
  const terms = catalogTerms("Ｒｉｖｅｒ・夕方", ["작은 우산", "Café"]);
  for (const word of ["riv", "夕", "river夕方", "작은우", "우산", "café"]) assert.ok(terms.includes(word));
  assert.ok(catalogTerms("1234 ", Array(50).fill("abcdefghijklm " + "xt ".repeat(256))).length <= 192);
  assert.equal(CatalogSearchInputSchema.safeParse({ query: " hello " }).data.query, "hello");
  for (const query of [" ", "x".repeat(121), "a\nb"]) assert.equal(CatalogSearchInputSchema.safeParse({ query }).success, false);
  assert.equal(CatalogSelectionSchema.safeParse({ providerId: 147, fingerprint: "f".repeat(64), lyrics: "no" }).success, false);
});

test("partial title and artist candidates work in either order, including the previous index", () => {
  const first = catalogQuery("산책 별빛");
  const second = catalogQuery("별빛 산책");
  assert.deepEqual(first.prefixes, second.prefixes);
  for (const search of [first, second]) {
    assert.deepEqual(search.leadingKeys, ["별빛", "산책"]);
    assert.ok(search.startsWithWord("산책길", ["밤별빛"]));
    assert.ok(search.startsWithWord("밤산책", ["별빛길"]));
    assert.ok(search.matches("달빛산책", ["별빛"]));
    assert.ok(search.prefixes.includes("별빛"));
    assert.ok(!search.matches("달빛", ["별빛"]));
  }
  const names = Array.from({ length: 40 }, (_, n) => String(n));
  const many = catalogQuery(names.join(" "));
  assert.ok(many.prefixes.length <= 30);
  assert.ok(many.leadingKeys.length <= 30);
  assert.deepEqual(many.prefixes, catalogQuery(names.reverse().join(" ")).prefixes);
});

test("ranking considers real words and compact names even with symbol credits and a truncated index", () => {
  for (const q of ["사랑", "사랑 !!!", "!!! 사랑"]) {
    const search = catalogQuery(q);
    assert.equal(search.startsWithWord("첫사랑", ["!!!"]), false);
    assert.equal(search.startsWithWord("사 랑 해", ["!!!"]), true);
    assert.equal(search.startsWithWord("첫사랑", ["!!!", "사랑해"]), true);
  }
  const crowded = Array.from({ length: 18 }, (_, i) => i + "abcdefghijk").join(" ") + " 첫사랑";
  assert.equal(catalogTerms(crowded, ["사랑해"]).includes("사랑"), false);
  assert.equal(catalogQuery("사랑").startsWithWord(crowded, ["사랑해"]), true);
});

test("a CJK fragment narrows the index while the complete text still filters results", () => {
  for (const [title, part] of [["달빛산책", "빛산책"], ["雨の帰り道", "帰り"], ["朝のコーヒー", "コーヒー"], ["暮色中的湖水", "中的湖"]]) {
    const keys = catalogTerms(title, ["Team"]);
    const fragment = catalogQuery(part);
    assert.ok(fragment.prefixes.some(key => keys.includes(key)), part);
    assert.ok(fragment.matches(title, ["Team"]));
    assert.equal(catalogQuery(part + "꿈").matches(title, ["Team"]), false);
  }
  assert.ok(catalogTerms("빛".repeat(100), ["하늘".repeat(500)]).length <= 192);
});

test("symbol-only artists and tracks keep exact keys without colliding with ordinary punctuation", () => {
  const terms = catalogTerms("＋", ["!!!", "❤️", "캔디!"]);
  for (const label of ["+", "！ ！！", "❤"]) assert.ok(terms.includes(symbolKey(label)));
  assert.equal(symbolKey("캔디!"), undefined);
  assert.equal(symbolKey("   "), undefined);
  assert.ok(!terms.includes(symbolKey("!")));
  assert.ok(!catalogTerms("one + two", ["x!"]).includes(symbolKey("+")));
});

test("standalone symbol labels stay selective on either side of a compound search", () => {
  for (const [title, artist, query] of [
    ["Sunrise", "!!!", "！！！ Sunrise"], ["Sunrise", "!!!", "Sunrise !!!"],
    ["＋", "Sandy Bay", "+ sandy bay"], ["＋", "Sandy Bay", "Sandy Bay +"],
    ["＋", "!!!", "!!! +"], ["❤️", "!!!", "❤ !!!"], ["❤️", "!!!", "❤️ !!!"],
    ["Sunrise", "!!!", "！ ！！ Sunrise"], ["Sunrise", "!!!", "Sunrise ！ ！！"],
  ]) {
    const search = catalogQuery(query);
    assert.equal(search.hasSymbol, true);
    assert.ok(catalogTerms(title, [artist]).includes(search.exact));
    assert.equal(search.matches(title, [artist]), true);
    assert.equal(search.matches(title, ["Another artist"]), false);
  }
  assert.equal(catalogQuery("+ !!!").matches("+#!!!", ["Sunrise"]), false);
  assert.equal(catalogQuery("+ !!!").matches("+!", ["!!"]), false);
  for (const [query, title, artist] of [
    ["+ ? and the Mysterians", "+", "? and the Mysterians"],
    ["!!! - Sunrise", "Sunrise", "!!!"], ["Sunrise — !!!", "Sunrise", "!!!"],
    ["! !! +", "!!!", "+"], ["+ - !!!", "+", "!!!"],
  ]) {
    const search = catalogQuery(query);
    assert.equal(search.matches(title, [artist]), true, query);
    assert.ok(search.exacts.some(key => catalogTerms(title, [artist]).includes(key)), query);
  }
  assert.ok(catalogQuery("!!! Sunrise").prefixes.includes("#!!!"));
  assert.ok(catalogQuery("+ !!!").prefixes.includes("@#+!!!"));
  assert.equal(catalogQuery("!!! Sunrise").matches("!", ["!! Sunrise"]), false);
  const many = catalogQuery("! ".repeat(31) + "+");
  const manyTerms = catalogTerms("!".repeat(31), ["+"]);
  assert.ok(many.exacts.length <= 30);
  assert.ok(many.prefixes.some(key => manyTerms.includes(key)));
  assert.equal(many.matches("!".repeat(31), ["+"]), true);
  const band = "? and the Mysterians";
  const index = catalogTerms("Example", [band]);
  for (const text of [band, "? and the Mys", band + " Example"]) {
    const query = catalogQuery(text);
    assert.ok(index.includes(query.exact) || index.includes(query.prefix));
    assert.equal(query.matches("Example", [band]), true);
  }
  assert.equal(catalogQuery("!!! sun").matches("Sunrise", ["!!!"]), true);
  assert.equal(catalogQuery("!!! sun").matches("Sunrise!!!", ["Sandy"]), false);
  assert.equal(catalogQuery("One + Two").matches("One + Two", ["Sandy"]), true);
  assert.equal(catalogQuery("One - Two").hasSymbol, false);
  assert.equal(catalogQuery("！ ！！").matches("Sunrise", ["!!!"]), true);
});

test("a provider removal is distinct from temporary service failure", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 404 }));
  assert.equal(await fetchSelection(145, "ignored"), null);
  // Isolate this provider cooldown from the following lookup scenarios.
  t.mock.method(Date, "now", () => 1_000);
  fetch.mock.mockImplementation(async () => new Response(null, { status: 429 }));
  await assert.rejects(fetchSelection(145, "ignored"), /429/);
  await assert.rejects(fetchSelection(145, "ignored"), /429/);
  assert.equal(fetch.mock.callCount(), 2);
});

test("a second spelling cannot break a tie between conflicting timed results", async t => {
  const credit = { ...request, title: request.title + " (feat. 해)" };
  const one = { ...sample, name: credit.title };
  const two = { ...one, id: 149, syncedLyrics: "[00:04]다른 시간" };
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json([one, two]));
  await assert.rejects(searchDirectTrack(credit), { code: "EXTERNAL_TRACK_NOT_FOUND" });
  assert.equal(fetch.mock.callCount(), 1);
  fetch.mock.mockImplementationOnce(async () => Response.json([]));
  await assert.rejects(searchDirectTrack(credit), { code: "EXTERNAL_TRACK_NOT_FOUND" });
  assert.equal(fetch.mock.callCount(), 3);
});

test("symbol-only guests can be searched in joined artist credits or a title credit", () => {
  for (const [title, artists] of [
    ["Something", ["Lead feat. !!!"]], ["Something", ["Lead & !!!"]],
    ["Something", ["Lead, !!!, +"]], ["Something (feat. !!!)", ["Lead"]],
    ["Something", ["Blue Star X feat. ！！！"]],
  ]) {
    const terms = catalogTerms(title, artists);
    const query = catalogQuery("!!!");
    assert.equal(query.matches(title, artists), true);
    assert.ok(terms.includes(query.exact));
    assert.equal(catalogQuery("!").matches(title, artists), false);
    assert.ok(catalogQuery("!!! Something").matches(title, artists));
    assert.ok(terms.length <= 192);
  }
  assert.equal(catalogQuery("!!!").matches("Something!!!", ["Lead"]), false);
  assert.equal(catalogQuery("!!!").matches("Something", ["Lead!!!"]), false);
});

test("summary metadata uses the first populated lyrics provider", () => {
  const { trackSummary } = require(base + "shared/tools/trackSummary");
  const data = trackSummary({ title: "Other", artists: ["Test"], album: null, albumArt: "", publishedAt: null,
    createdAt: new Date().toISOString(), stats: { viewCount: 0, favoriteCount: 0 }, storyCount: 0,
    durationInSeconds: 60, lyrics: { lrclib: [], none: [{ start: 7, end: 60, text: "test" }] } });
  assert.equal(data.lineCount, 1);
  assert.equal(data.firstLineAt, 7);
});

test("exact title and artist are indexed together in either order", () => {
  const terms = catalogTerms("비 오는 오후", ["작은 우산"]);
  assert.ok(terms.includes("=비오는오후작은우산"));
  assert.ok(terms.includes("=작은우산비오는오후"));
});

test("exact catalog keys and final filtering agree on title and guest pairs in both orders", () => {
  for (const [title, artist, bare, guest] of [
    ["Something (feat. !!!)", "Lead", "Something", "!!!"],
    ["+ (feat. !!!)", "Lead", "+", "!!!"],
    ["? Love", "Lead feat. !!!", "? Love", "!!!"],
    ["? Love [Ft. !!!]", "Lead", "? Love", "!!!"],
    ["Something feat. !!!", "Lead", "Something", "!!!"],
    ["Something feat. !!! - Live", "Lead", "Something - Live", "!!!"],
    ["Song feat. f(x)", "Lead", "Song", "f(x)"],
    ["Song (feat. f(x))", "Lead", "Song", "f(x)"],
    ["Song [ft. (G)I-DLE] - Live", "Lead", "Song - Live", "(G)I-DLE"],
    ["Song feat. f(x) (Acoustic)", "Lead", "Song (Acoustic)", "f(x)"],
    ["Song feat. !!! (Sped Up)", "Lead", "Song (Sped Up)", "!!!"],
    ["Song feat. Bob (Radio Edit)", "Lead", "Song (Radio Edit)", "Bob"],
    ["Song feat. Bob(Live)", "Lead", "Song (Live)", "Bob"],
    ...["Live - 2024", "Live at Wembley (2024)", "Remixed by Bob", "Remixes"].map(edition =>
      ["Song feat. !!! (" + edition + ")", "Lead", "Song (" + edition + ")", "!!!"]),
    ["Something (feat. 달) - Live", "Lead", "Something - Live", "달"],
  ]) {
    const index = catalogTerms(title, [artist]);
    for (const text of [bare + " " + guest, guest + " " + bare]) {
      const query = catalogQuery(text);
      assert.ok(query.exacts.some(key => index.includes(key)), text);
      assert.equal(query.matches(title, [artist]), true, text);
      assert.equal(query.matches("Different", ["Other"]), false, text);
    }
  }
  assert.equal(catalogQuery("!!! ? Love").matches("Love", ["Lead feat. !!!"]), false);
  for (const title of ["Song feat. f(x)", "Song (feat. f(x))",
    "Song (feat. " + "참여 가수, ".repeat(58) + "긴 목록 끝)"]) {
    assert.equal(catalogQuery("LeadSong").matches(title, ["Lead"]), true);
    assert.ok(catalogTerms(title, ["Lead"]).includes(catalogQuery("LeadSong").exact));
  }
  assert.equal(catalogQuery("!!! Train").matches("Rain (feat. !!!)", ["Lead"]), false);
  assert.equal(catalogQuery("！ ！！ ? Love").matches("? Love (feat. !!!)", ["Lead"]), true);
  assert.equal(catalogQuery("!!!").matches("Song feat. !!! - Live", ["Lead"]), true);
});
