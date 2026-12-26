const assert = require("node:assert/strict");
const { test } = require("node:test");
process.env.FUNCTIONS_EMULATOR = "true";
process.env.GCLOUD_PROJECT = "fixture-lymo";
process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:1";
const base = "../../apps/functions/lib/apps/functions/src/";
require(base + "config/firebase");
const { chooseDirectTrack, catalogChoices, fetchSelection, searchDirectTrack } =
  require(base + "integrations/lrclib/tools/searchLRCLib");
const { catalogTerms } = require(base + "shared/tools/catalogTerms");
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
  for (const change of [{ id: 133 }, { duration: 124 }, { name: "다른 곡" },
    { artistName: "다른 사람" }, { syncedLyrics: null }]) {
    network.mock.mockImplementation(async () => Response.json({ ...sample, ...change }));
    assert.equal(await fetchSelection(147, fingerprint), null);
  }
  assert.equal(await fetchSelection(-4, "ignored"), null);
  assert.equal(network.mock.callCount(), 6);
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
  assert.deepEqual(mergeResults([saved], [match]), [saved]);
  assert.equal(mergeResults([saved], [match, { ...match, timed: false },
    { ...match, title: match.title + " Live" }, { ...match, durationInSeconds: 180 }]).length, 4);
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
