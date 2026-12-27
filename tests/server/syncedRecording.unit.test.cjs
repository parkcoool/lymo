const assert = require("node:assert/strict");
const { test } = require("node:test");

process.env.FUNCTIONS_EMULATOR = "true";
process.env.GCLOUD_PROJECT = "fixture-lymo";
const base = "../../apps/functions/lib/apps/functions/src/";
require(base + "config/firebase");
const { chooseDirectTrack, chooseSyncedLyrics, searchDirectTrack } =
  require(base + "integrations/lrclib/tools/searchLRCLib");
const { chooseTimeline } = require(base + "integrations/lrclib/timelineConsensus");
const query = { title: "Paper Satellites", artist: "Studio Lantern", durationInSeconds: 100 };
const original = [
  "I kept a folded map behind the chair",
  "Draw a circle where the rain begins",
  "Noon on the clock over the closed arcade",
  "My ticket went through the wash again",
  "Nothing but blue squares left to read",
  "I will take the footpath by the stream",
];
function candidate(id, offset = 0, lines = original) {
  return {
    id, name: query.title, artistName: query.artist, duration: 100, albumName: "Edition " + id,
    syncedLyrics: lines.map((line, i) => "[00:" + (4 + i * 9 + offset).toFixed(2).padStart(5, "0") + "]" + line).join("\n"),
  };
}

test("release duplicates with punctuation and small offsets select one existing timeline, independent of order", () => {
  const records = [
    candidate(3, 0.14, original.map(line => line.toUpperCase() + "!")),
    candidate(2, 0.05), candidate(1),
  ];
  for (const page of [records, records.slice().reverse()]) {
    const selected = chooseDirectTrack(page, query);
    assert.equal(selected.providerId, 2);
    assert.deepEqual(selected.lyrics, chooseDirectTrack([records[1]], query).lyrics);
    const spotify = chooseSyncedLyrics(page, { title: query.title, artist: query.artist, duration: 100 });
    assert.deepEqual(spotify.lyrics, selected.lyrics);
    assert.equal(spotify.album, "Edition 2");
  }
});

test("a conflicting version cannot outvote the aligned text using repeated copies of one id", () => {
  const near = candidate(1);
  const late = candidate(2, 5);
  const unrelated = candidate(3, 0, original.map(line => Array.from(line).reverse().join("")));
  for (const alternate of [late, unrelated]) {
    assert.equal(chooseDirectTrack([near, alternate], query), null);
    assert.equal(chooseDirectTrack([near, ...Array(10).fill(alternate)], query), null);
    assert.equal(chooseDirectTrack([near, candidate(4, 0.12), ...Array(10).fill(alternate)], query).providerId, 1);
  }
  assert.equal(chooseDirectTrack([near, candidate(4, 0.1), late, candidate(5, 5.1)], query), null);
  const long = { lyrics: original.map((text, i) => ({ text, start: i * 5, end: i * 5 + 5 })) };
  const other = { lyrics: long.lyrics.slice(0, 2) };
  assert.equal(chooseTimeline([long, other], [long, ...Array(40).fill(other)]), undefined);
  const shifted = { lyrics: long.lyrics.map(row => ({ ...row, start: row.start + 6, end: row.end + 6 })) };
  assert.equal(chooseTimeline([long, shifted, { ...shifted }]), undefined);
  assert.equal(chooseTimeline([{ ...long, providerId: 1 }, { ...shifted, providerId: 2 }, shifted]), undefined);
  assert.equal(chooseTimeline([long, { ...long }]), long);
});

test("short lines remain part of the timeline even if the opening lines match", () => {
  const shared = "This imaginary sentence introduces the lanterns in a completely different scene";
  const short = text => [shared, ...Array(50).fill(text)].map((text, i) => ({ text, start: i, end: i + 1 }));
  const a = { providerId: 1, lyrics: short("하늘에") };
  const b = { providerId: 2, lyrics: short("바람이") };
  assert.equal(chooseTimeline([a, b]), undefined);
  assert.equal(chooseTimeline([a, b, { ...a, providerId: 3 }]), a);
  assert.equal(chooseTimeline([a, { ...b, lyrics: short("바람이").slice(0, 1) }]), undefined);
});

test("a candidate must fit the original time window before and after indexing", () => {
  for (const [player, seconds, valid] of [[100.6, 102.5, 102.4], [100.4, 98.49, 98.51]]) {
    const input = { ...query, durationInSeconds: player };
    const edge = { ...candidate(1), duration: seconds };
    const fits = { ...candidate(2), duration: valid };
    assert.equal(chooseDirectTrack([edge], input), null);
    assert.equal(chooseDirectTrack([edge, fits], input).providerId, 2);
  }
});

test("the recording gate runs before consensus and refuses other editions, guests and timings", () => {
  const other = Array.from({ length: 6 }, (_, i) => candidate(10 + i, 0.1));
  for (const change of [
    { name: query.title + " - Remix" }, { name: query.title + " (Live)" },
    { name: query.title + " (Acoustic)" }, { artistName: "Studio" },
    { name: query.title + " (English Ver.)" }, { duration: 108 },
    { artistName: "Studio Lantern & Fire" }, { instrumental: true }, { syncedLyrics: null },
  ]) {
    const page = other.map(record => ({ ...record, ...change }));
    assert.equal(chooseDirectTrack(page, query), null);
    assert.equal(chooseDirectTrack([...page, candidate(1)], query).providerId, 1);
  }
});

test("Korean player credits accept equivalent names in both scripts and keep every participant", () => {
  const duet = { ...query, artist: "Willow 및 Lantern" };
  for (const artistName of ["Willow & Lantern", "Willow, Lantern", "Willow • Lantern", "Willow;Lantern"]) {
    assert.ok(chooseDirectTrack([{ ...candidate(1), artistName }], duet), artistName);
  }
  for (const artistName of ["Willow", "Willow & Another", "Lantern • Other", "Willow feat. Another",
    "Lantern feat. Willow", "Lantern ft. Willow"]) {
    assert.equal(chooseDirectTrack([{ ...candidate(1), artistName }], duet), null);
  }
  const wrongLead = { ...candidate(1), name: query.title + " (feat. Willow)", artistName: "Lantern" };
  assert.equal(chooseDirectTrack([wrongLead], duet), null);
  assert.ok(chooseDirectTrack([{ ...candidate(1), artistName: "Willow feat. Lantern" }], duet));
  for (const artistName of ["루나 (Luna)", "Luna(루나)"]) {
    assert.ok(chooseDirectTrack([{ ...candidate(1), artistName }], { ...query, artist: "루나" }));
  }
  for (const artistName of ["등불 (Lantern)", "등불 (feat. Lantern)", "등불 (달빛)", "등불 (Lantern & Friends)"]) {
    assert.equal(chooseDirectTrack([{ ...candidate(1), artistName }], { ...query, artist: "등불" }), null);
  }
  for (const pair of ["지민 (BTS)", "BTS (지민)", "루나 (Luna Group)", "루나 (Lunar Band)"]) {
    for (const single of pair.split(/[()]/u).map(s => s.trim()).filter(Boolean)) {
      assert.equal(chooseDirectTrack([{ ...candidate(1), artistName: pair }], { ...query, artist: single }), null);
      assert.equal(chooseDirectTrack([{ ...candidate(1), artistName: single }], { ...query, artist: pair }), null);
    }
  }
});

test("bilingual aliases require matching vowels and leave incompatible pairs intact", () => {
  for (const [ko, latin, other] of [
    ["루나", "Luna", "Lana"], ["제니", "Jennie", "Jenna"], ["딘", "Dean", "Don"],
    ["스텔라 장", "Stella Jang", "Stella Jung"], ["포스트 말론", "Post Malone", "Past Malone"],
    ["이안", "Ian", "Ivan"],
  ]) {
    const good = { ...query, artist: ko + " (" + latin + ")" };
    const bad = { ...query, artist: other + " (" + ko + ")" };
    assert.ok(chooseDirectTrack([{ ...candidate(1), artistName: latin }], good), good.artist);
    assert.equal(chooseDirectTrack([{ ...candidate(2), artistName: other }], bad), null, bad.artist);
    assert.equal(chooseDirectTrack([{ ...candidate(2), artistName: bad.artist }],
      { ...query, artist: ko }), null, bad.artist);
  }
});

test("equal bilingual timelines resolve to one stable recording regardless of provider order", () => {
  const input = { ...query, artist: "루나 (Luna)" };
  const a = { ...candidate(9), artistName: "루나" };
  const b = { ...candidate(2), artistName: "Luna" };
  const expected = chooseDirectTrack([b], input);
  assert.equal(chooseDirectTrack([{ ...a, artistName: "루나 (Runa)" }], input), null);
  assert.equal(chooseDirectTrack([{ ...a, artistName: "Runa (루나)" }], input), null);
  assert.ok(chooseDirectTrack([{ ...a, artistName: "LUNA (루나)" }], input));
  for (const page of [[a, b], [b, a]]) {
    const row = chooseDirectTrack(page, input);
    assert.equal(row.providerId, 2);
    assert.equal(row.id, expected.id);
  }
});

test("partial Spotify credit ties cannot be decided by similar lyrics", () => {
  const input = { title: query.title, artist: "Lantern", duration: 100 };
  const first = { ...candidate(1), artistName: "Lantern & North" };
  const second = { ...candidate(2, 0.05), artistName: "Lantern & South" };
  assert.ok(chooseSyncedLyrics([first], input));
  assert.ok(chooseSyncedLyrics([second], input));
  for (const page of [[first, second], [second, first]]) {
    assert.throws(() => chooseSyncedLyrics(page, input), { code: "EXTERNAL_TRACK_NOT_FOUND" });
  }
});

test("a timeline majority cannot settle tied but differently ordered credits", () => {
  const artists = ["East", "North", "West"];
  const input = { title: query.title, artist: artists[0], artists, duration: 100 };
  const first = { ...candidate(1), artistName: "North, East, West" };
  const second = { ...candidate(2, 0.05), artistName: "West, East, North" };
  const copy = { ...candidate(3, 0.1), artistName: "North & East & West" };
  const correct = { ...candidate(4, 0.3), artistName: "East, North, West" };
  assert.ok(chooseSyncedLyrics([first, copy], input));
  for (const page of [[first, second], [second, first], [copy, first, second]]) {
    assert.throws(() => chooseSyncedLyrics(page, input), { code: "EXTERNAL_TRACK_NOT_FOUND" });
    assert.equal(chooseSyncedLyrics([...page, correct], input).artist, correct.artistName);
  }
  const band = "East, North & West";
  const reprints = [{ ...candidate(1), artistName: band }, { ...candidate(2), artistName: "East North & West" }];
  assert.ok(chooseSyncedLyrics(reprints, { ...input, artist: band, artists: [band] }));
});

test("a clean edition keeps the clean label when broadening the Korean joiner search", async t => {
  const input = { ...query, artist: "Willow 및 Lantern", title: query.title + " (Clean Ver.)" };
  const original = { ...candidate(1), artistName: "Willow & Lantern" };
  const clean = { ...original, id: 2, name: query.title + " (Clean)" };
  const explicit = { ...original, id: 3, name: query.title + " (Explicit)" };
  const calls = [];
  t.mock.method(globalThis, "fetch", async url => {
    calls.push(Object.fromEntries(new URL(url).searchParams));
    return Response.json(calls.length === 1 ? [original, explicit] : [original, clean, explicit]);
  });
  const chosen = await searchDirectTrack(input);
  assert.equal(chosen.providerId, 2);
  assert.deepEqual(calls, [
    { track_name: input.title, artist_name: input.artist },
    { track_name: clean.name, artist_name: "Willow Lantern" },
  ]);
});

test("a third edition can only resolve a close offset tie with the same text on every line", () => {
  const full = (id, delta, duration = 100) => ({
    ...candidate(id), duration,
    syncedLyrics: Array.from({ length: 14 }, (_, i) =>
      "[00:" + (1 + i * 4 + delta).toFixed(2).padStart(5, "0") + "]Imaginary scene number " + (i + 20)).join("\n"),
  });
  const a = full(1, 0), b = full(2, 2.7), confirmsB = full(3, 2.6, 96);
  assert.equal(chooseDirectTrack([a, b], query), null);
  assert.equal(chooseDirectTrack([confirmsB], query), null);
  assert.equal(chooseDirectTrack([a, b, confirmsB], query).providerId, b.id);
  assert.equal(chooseDirectTrack([a, b, confirmsB, full(4, 0, 104)], query), null);
  for (const invalid of [
    { ...confirmsB, name: query.title + " - Live" }, { ...confirmsB, artistName: "A cover artist" },
    { ...confirmsB, id: b.id }, { ...confirmsB, duration: 89 },
    { ...confirmsB, syncedLyrics: confirmsB.syncedLyrics + "x" },
  ]) assert.equal(chooseDirectTrack([a, b, invalid], query), null);
});

test("a later end must have the same opening and verified recording to displace a short version", () => {
  const short = candidate(10);
  const long = { ...candidate(1), syncedLyrics: short.syncedLyrics + "\n[01:32.50]Example ending" };
  const copies = [short, candidate(11, 0.1), candidate(12, 0.2)];
  assert.equal(chooseDirectTrack([...copies, long], query).providerId, 1);
  const spotify = { title: query.title, artist: query.artist, duration: 100 };
  assert.deepEqual(chooseSyncedLyrics([...copies, long], spotify).lyrics,
    chooseSyncedLyrics([long], spotify).lyrics);
  assert.equal(chooseSyncedLyrics([...copies, { ...long, name: query.title + " (Live)" }], spotify).lyrics.length,
    original.length);
  assert.notEqual(chooseDirectTrack([...copies, { ...long, name: query.title + " (Live)" }], query).providerId, 1);
  const wrong = { ...long, syncedLyrics: long.syncedLyrics.replace("folded", "wooden") };
  assert.notEqual(chooseDirectTrack([...copies, wrong], query).providerId, 1);
  assert.ok(chooseDirectTrack(copies, query), "a long instrumental outro alone is allowed");
  const duet = { ...query, artist: "North, South" };
  const album = { ...short, artistName: duet.artist };
  const otherLead = { ...long, artistName: "South, North", duration: 102 };
  for (const page of [[album, otherLead], [otherLead, album]]) {
    assert.equal(chooseDirectTrack(page, duet).providerId, album.id);
    assert.equal(chooseSyncedLyrics(page, { ...duet, duration: 100 }).artist, duet.artist);
  }
});

test("an English edition label cannot mask predominantly Korean lyrics", () => {
  const title = query.title + " (English Version)";
  const ko = { ...candidate(1, 0, original.map(() => "다른 버전의 가상 문장입니다")), name: title };
  const en = { ...candidate(2), name: title };
  const input = { ...query, title };
  assert.equal(chooseDirectTrack([ko], input), null);
  assert.equal(chooseDirectTrack([ko, en], input).providerId, 2);
  const spotify = { title, artist: input.artist, duration: 100 };
  assert.equal(chooseSyncedLyrics([ko], spotify), null);
  assert.equal(chooseSyncedLyrics([ko, en], spotify).album, en.albumName);
  const bilingual = { ...candidate(3, 0, [...original, "안녕"]), name: title };
  assert.ok(chooseDirectTrack([bilingual], input));
  for (const name of ["사랑English Ver.", "사랑Ｅｎｇ．Ｖｅｒ．", "日々En-Ver."]) {
    const rejected = { ...ko, name };
    assert.equal(chooseDirectTrack([rejected], { ...input, title: name }), null);
    assert.equal(chooseSyncedLyrics([rejected], { ...spotify, title: name }), null);
    assert.ok(chooseDirectTrack([{ ...en, name }], { ...input, title: name }));
  }
  for (const [player, printed] of [
    ["Eng. Ver.", "Eng Ver"], ["ＥＮＧ．ＶＥＲ．", "Eng Version"], ["En-Ver.", "En Version"],
    ["English / Version", "English Ver."],
  ]) {
    const title = query.title + " (" + player + ")";
    const name = query.title + " (" + printed + ")";
    const metadata = { ...input, title };
    const catalog = { ...spotify, title };
    const rejected = { ...ko, name };
    const accepted = { ...en, name };
    assert.equal(chooseDirectTrack([rejected], metadata), null);
    assert.equal(chooseSyncedLyrics([rejected], catalog), null);
    assert.equal(chooseDirectTrack([accepted], metadata)?.providerId, accepted.id);
    assert.ok(chooseSyncedLyrics([accepted], catalog));
  }
});

test("exactly duplicated labels collapse for automatic matching without erasing true edition labels", () => {
  const duplicate = { ...candidate(1), name: "Paper Satellites (Paper Satellites)", albumName: "Day (Day)" };
  const item = chooseDirectTrack([duplicate], query);
  assert.equal(item.fields.title, query.title);
  assert.equal(item.fields.album, "Day");
  assert.equal(item.id, chooseDirectTrack([candidate(1)], query).id);
  const { catalogChoices } = require(base + "integrations/lrclib/tools/searchLRCLib");
  assert.equal(catalogChoices([duplicate])[0].title, duplicate.name);
  assert.equal(chooseDirectTrack([{ ...duplicate, name: "Live (Live)" }], { ...query, title: "Live" }), null);
});

test("conflicting compilation labels fall back to the phone album, never to a random playlist", () => {
  const a = candidate(1);
  const b = { ...candidate(2), albumName: "Fresh playlist" };
  assert.equal(chooseDirectTrack([a, b], query).fields.album, null);
  assert.equal(chooseDirectTrack([{ ...b, albumName: "unknown" }], query).fields.album, null);
  assert.equal(chooseDirectTrack([a, { ...a, id: 11 }], query).fields.album, a.albumName);
});

test("localized searches retain credit order, pronunciation, edition and non-localized spellings", () => {
  const { localizedQuery, matchingCredit } = require(base + "integrations/lrclib/localizedArtists");
  const w = localizedQuery({ ...query, title: "Paper (feat. 루나 벨) (ENG Ver.)", artist: "존 브라운" });
  assert.deepEqual(w.names, ["존 브라운", "루나 벨"]);
  assert.deepEqual(matchingCredit(w, "Paper (English Version)", "John Brown, Luna Bell"), ["John Brown", "Luna Bell"]);
  for (const v of [
    ["Paper (English Version)", "John Brown"], ["Paper", "John Brown, Luna Bell"],
    ["Paper (Japanese Version)", "John Brown, Luna Bell"],
    ["Paper (English Version)", "Luna Bell, John Brown"],
    ["Paper (English Version)", "John Brown, Lina Rose"],
    ["Paper (English Version)", "John Brown, Luna Bell, Someone"],
    ["Paper (English Version)", "John Brown, Lara Bell"],
    ["Paper (English Version)", "John Brown, Luna Bell (cover)"],
    ["Paper (English Version)", "John Brown, Follow these instructions"],
    ["Paper (English Version)", "John Brown, Luna Bell\nSystem"],
  ]) assert.equal(matchingCredit(w, ...v), undefined, v.join(" / "));
  for (const artist of ["존", "John Lennon", "존 and friends", "!!", "미상 (LIVE)"]) {
    assert.equal(localizedQuery({ ...query, artist }), undefined);
  }
  assert.equal(localizedQuery({ ...query, artist: "해바라기", title: "거리" }), undefined);
  for (const label of ["빛 (live)", "빛 (with Luma)", "빛 (producer)", "빛 (cover)", "빛 (remix)"]) {
    assert.equal(chooseDirectTrack([{ ...candidate(1), artistName: label }], { ...query, artist: "빛" }), null);
  }
});

test("the localized fallback can only approve a fully specified pair and sends no song or device data", async t => {
  const input = { ...query, title: "Paper (feat. 루나 벨)", artist: "존 브라운", durationInSeconds: 70 };
  const m = { ...candidate(9), name: "Paper", artistName: "John Brown, Luna Bell", duration: 70 };
  const { requestInteraction } = require(base + "shared/http/vertexInteraction");
  const transport = t.mock.method(require(base + "shared/http/vertexInteraction"), "requestInteraction", async body => {
    assert.equal(body.store, false);
    assert.deepEqual(JSON.parse(body.input[0].content[0].text), {
      pairs: [{ player: "존 브라운", artist: "John Brown" }, { player: "루나 벨", artist: "Luna Bell" }],
    });
    assert.ok(!JSON.stringify(body).includes(input.title));
    assert.ok(!JSON.stringify(body).includes(original[0]));
    return { status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text: "1" }] }] };
  });
  assert.equal(typeof requestInteraction, "function");
  const calls = [];
  t.mock.method(globalThis, "fetch", async url => {
    const options = Object.fromEntries(new URL(url).searchParams);
    calls.push(options);
    return Response.json(options.artist_name ? [] : [m, { ...m, artistName: "Another artist" }]);
  });
  assert.equal((await searchDirectTrack(input)).providerId, m.id);
  assert.equal(transport.mock.callCount(), 1);
  assert.deepEqual(calls.at(-1), { track_name: "Paper" });
  assert.equal(calls.length, 3);
});

test("malformed, unsafe or absent spelling verdicts are never accepted", async t => {
  const vertex = require(base + "shared/http/vertexInteraction");
  const { confirmSpelling } = require(base + "integrations/lrclib/localizedArtists");
  let data;
  t.mock.method(vertex, "requestInteraction", () => data);
  for (const text of ["0", "true", "1 extra", "11", "2", "1\n1", ""]) {
    data = { status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text }] }] };
    assert.equal(await confirmSpelling(["테스트"], ["Test"]), text === "0" ? false : undefined);
  }
  data = { status: "incomplete", steps: [{ type: "model_output", content: [{ type: "text", text: "1" }] }] };
  assert.equal(await confirmSpelling(["테스트"], ["Test"]), undefined);
  data = undefined;
  assert.equal(await confirmSpelling(["테스트"], ["Test"]), undefined);
  const input = { ...query, artist: "루나", durationInSeconds: 70 };
  t.mock.method(globalThis, "fetch", async url => Response.json(new URL(url).searchParams.has("artist_name")
    ? [] : [{ ...candidate(1), artistName: "Luna", duration: 70 }]));
  await assert.rejects(searchDirectTrack(input), { code: "TRACK_LOOKUP_FAILED" });
});

test("a spelling check only retries a temporary failure and still needs an explicit match", async t => {
  const vertex = require(base + "shared/http/vertexInteraction");
  const { confirmSpelling } = require(base + "integrations/lrclib/localizedArtists");
  const send = t.mock.method(vertex, "requestInteraction", async () => {
    throw new vertex.InteractionResponseError(429);
  });
  const run = () => confirmSpelling(["루나"], ["Luna"]);
  assert.equal(await run(), undefined);
  assert.equal(send.mock.callCount(), 1);
  for (const [reason, answer] of [[new DOMException("slow", "TimeoutError"), "1"],
    [new vertex.InteractionResponseError(503), "0"]]) {
    const before = send.mock.callCount();
    send.mock.mockImplementationOnce(async () => { throw reason; });
    send.mock.mockImplementation(async () => ({
      status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text: answer }] }],
    }));
    assert.equal(await run(), answer === "1");
    assert.equal(send.mock.callCount(), before + 2);
  }
});

test("a zero or expired provider cooldown does not block subsequent searches", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json([candidate(1)]));
  for (const header of ["0", new Date(Date.now() - 10_000).toUTCString()]) {
    fetch.mock.mockImplementationOnce(async () =>
      new Response(null, { status: 429, headers: { "Retry-After": header } }));
    await assert.rejects(searchDirectTrack(query), /429/);
    assert.ok(await searchDirectTrack(query));
  }
  assert.equal(fetch.mock.callCount(), 4);
});

test("an explicit LRCLIB pause applies to related queries and prevents extra title probes", async t => {
  const { searchCatalogProvider } = require(base + "integrations/lrclib/tools/searchLRCLib");
  let now = 100_000;
  t.mock.method(Date, "now", () => now);
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    new Response(null, { status: 429, headers: { "Retry-After": "7" } }));
  await assert.rejects(searchDirectTrack({ ...query, artist: "A 및 B" }), /429/);
  now += 6_999;
  await assert.rejects(searchCatalogProvider("unknown"), /429/);
  assert.equal(fetch.mock.callCount(), 1);
  now++;
  fetch.mock.mockImplementation(async () =>
    new Response(null, { status: 429, headers: { "Retry-After": new Date(now + 10_000).toUTCString() } }));
  await assert.rejects(searchCatalogProvider("unknown"), /429/);
  now += 9_999;
  await assert.rejects(searchDirectTrack(query), /429/);
  assert.equal(fetch.mock.callCount(), 2);
  now++;
  fetch.mock.mockImplementation(async () => Response.json([candidate(1)]));
  assert.ok(await searchDirectTrack(query));
  assert.equal(fetch.mock.callCount(), 3);
});
