const assert = require("node:assert/strict");
const { test } = require("node:test");

process.env.FUNCTIONS_EMULATOR = "true";
process.env.GCLOUD_PROJECT = "demo-lymo";
process.env.SPOTIFY_CLIENT_SECRET = "fixture";
const base = "../../apps/functions/lib/apps/functions/src/integrations/";
require(base + "../config/firebase");
const { searchTracks } = require(base + "spotify/client");
const { chooseSpotifyTrack, spotifyTrackId } = require(base + "spotify/tools/searchSpotify");
const { chooseSyncedLyrics } = require(base + "lrclib/tools/searchLRCLib");
const query = { title: "달빛 산책", artist: "테스트 가수", durationInSeconds: 90 };
const track = {
  id: "sample_123",
  name: query.title,
  artists: [{ name: query.artist }],
  album: { name: "모의 음반", images: [] },
  duration_ms: 90_000,
};
const input = { title: query.title, artist: query.artist, duration: 90 };
const lyrics = {
  name: query.title,
  artistName: query.artist,
  albumName: "예시",
  duration: 90,
  syncedLyrics: "[00:00.00]테스트 줄 1\n[00:06.50]테스트 줄 2",
};

test("only usable provider IDs may form a Firestore reference, with or without external_ids", async (t) => {
  const variants = [
    { ...track, id: "not/a/document" }, { ...track, id: "" }, { ...track, artists: [] },
    track, { ...track, external_ids: null }, { ...track, external_ids: { isrc: null } },
    { ...track, external_ids: { isrc: "a/b" } }, { ...track, external_ids: { isrc: "SAMPLE456" } },
  ];
  const api = t.mock.method(globalThis, "fetch", async (url) => {
    const hostname = new URL(url).hostname;
    if (hostname === "accounts.spotify.com") return Response.json({ access_token: "sample", expires_in: 60 });
    assert.equal(hostname, "api.spotify.com");
    return Response.json({ tracks: { items: variants } });
  });
  const tracks = await searchTracks("가상 곡");
  assert.equal(api.mock.callCount(), 2);
  assert.deepEqual(tracks.map(spotifyTrackId), [track.id, track.id, track.id, track.id, "SAMPLE456"]);
});

test("recording labels separate alternate performances even when their lengths match", () => {
  for (const label of ["(Live)", "[Acoustic]", "- Instrumental", "(Demo Remix)", "(Sped Up)"]) {
    const variant = { ...track, name: query.title + " " + label };
    assert.equal(chooseSpotifyTrack([variant], query), null);
    assert.equal(chooseSpotifyTrack([variant, track], query), track);
    assert.equal(chooseSpotifyTrack([track, variant], { ...query, title: variant.name }), variant);
  }
  assert.equal(chooseSpotifyTrack([track], { ...query, durationInSeconds: 130 }), null);
  assert.equal(chooseSpotifyTrack([track], { ...query, artist: "다른 가수" }), null);
  assert.equal(chooseSpotifyTrack([track], { ...query, artist: query.artist + ", 둘째" }), track);
  const second = { ...track, name: "달빛 산책 (Part 2)" };
  assert.equal(chooseSpotifyTrack([second], { ...query, title: "달빛 산책 (Part 1)" }), null);
});

test("title comparisons support full-width letters, bracketed credits and a title that is itself Live", () => {
  const namedLive = { ...track, name: "Live" };
  assert.equal(chooseSpotifyTrack([namedLive], { ...query, title: "ＬＩＶＥ" }), namedLive);
  const feat = { ...track, name: query.title + " (feat. 둘째)" };
  assert.equal(chooseSpotifyTrack([feat], query), feat);
  assert.equal(chooseSpotifyTrack([feat, track], query), track);
});

test("tied catalog candidates with different lead singers fall back to the player metadata", () => {
  const wanted = { ...query, artist: "East, North, West" };
  const version = names => ({ ...track, artists: names.map(name => ({ name })) });
  const a = version(["West", "East", "North"]);
  const b = version(["North", "East", "West"]);
  const c = version(["East", "North", "West"]);
  for (const page of [[a, b], [b, a]]) {
    assert.equal(chooseSpotifyTrack(page, wanted), null);
    assert.equal(chooseSpotifyTrack([...page, c], wanted), c);
    assert.equal(chooseSpotifyTrack([c, ...page], wanted), c);
  }
  assert.equal(chooseSpotifyTrack([c, { ...c, id: "reissue" }], wanted), c);
});

test("synced lyrics are ranked by title, artist and time, skipping unrelated and unparseable results", () => {
  const rejected = [
    null, { ...lyrics, duration: 92.01 }, { ...lyrics, name: "다른 곡" },
    { ...lyrics, artistName: "다른 가수" }, { ...lyrics, syncedLyrics: "시간 정보 없음" },
    { ...lyrics, syncedLyrics: null }, { ...lyrics, syncedLyrics: "x".repeat(40_001) },
    { ...lyrics, name: query.title + " - Live" }, { ...lyrics, name: "" }, { ...lyrics, artistName: "" },
  ];
  assert.equal(chooseSyncedLyrics(rejected, input), null);
  const close = { ...lyrics, albumName: "유사", duration: 92, artistName: query.artist + " & 별" };
  assert.equal(chooseSyncedLyrics([close], input).album, "유사");
  const best = chooseSyncedLyrics([...rejected, close, lyrics], input);
  assert.equal(best.album, "예시");
  assert.deepEqual(best.lyrics.map(({ start, end }) => [start, end]), [[0, 6.5], [6.5, 90]]);
  assert.throws(() => chooseSyncedLyrics(Array(501).fill(lyrics), input), /Unexpected/);
});

test("equal-ranked conflicting lyrics require manual selection, duplicate releases do not", () => {
  const other = { ...lyrics, syncedLyrics: "[00:02.00]다른 시각" };
  for (const pair of [[lyrics, other], [other, lyrics]]) {
    assert.throws(() => chooseSyncedLyrics(pair, input), { code: "EXTERNAL_TRACK_NOT_FOUND" });
  }
  assert.equal(chooseSyncedLyrics([lyrics, { ...lyrics, albumName: "다른 음반" }], input).album, lyrics.albumName);
  assert.equal(chooseSyncedLyrics([lyrics, { ...other, instrumental: true }], input).album, lyrics.albumName);
  assert.equal(chooseSyncedLyrics([{ ...lyrics, artistName: "Solo & !!!" }], { ...input, artist: "Solo" }), null);
  assert.equal(chooseSpotifyTrack([{ ...track, artists: [{ name: "Solo" }, { name: "!!!" }] }],
    { ...query, artist: "Solo" }), null);
});

test("language editions stay distinct even with a long common title", () => {
  for (const title of ["Home", "This is the very long name of the demonstration song"]) {
    const edition = { ...track, name: title + " - Japanese Version" };
    assert.equal(chooseSpotifyTrack([edition], { ...query, title }), null);
    assert.equal(chooseSpotifyTrack([edition], { ...query, title: title + " (English Version)" }), null);
    assert.equal(chooseSpotifyTrack([edition], { ...query, title: title + " (Japanese Version)" }), edition);
  }
});

test("equivalent recording labels with different punctuation can match", () => {
  for (const [title, name] of [["Home Live", "Home (Live)"], ["Home (Sped Up)", "Home (Sped-Up)"]]) {
    const recording = { ...track, name };
    assert.equal(chooseSpotifyTrack([recording], { ...query, title }), recording);
    assert.equal(chooseSpotifyTrack([recording], { ...query, title: "Home" }), null);
  }
});

function checkEdition(player, printed, expected) {
  const item = { ...track, name: printed };
  const metadata = chooseSpotifyTrack([item], { ...query, title: player });
  const synced = chooseSyncedLyrics([{ ...lyrics, name: printed }], { ...input, title: player });
  const pair = player + " / " + printed;
  assert.equal(metadata, expected ? item : null, pair);
  assert.equal(synced?.title ?? null, expected ? printed : null, pair);
}

const longTitle = "The quiet road to a small seaside village";

test("catalog and lyric ranking keep short edition labels even on long titles", () => {
  for (const label of ["Clean", "Explicit", "Cover", "Demo", "Radio Edit", "Mix", "Short",
    "Inst.", "Piano", "Remastered", "Acapella", "A Cappella", "라이브", "커버", "어쿠스틱", "반주", "리믹스",
    "한국어버전", "ライブ", "ライブ版", "JP", "FR", "English", "日本語版", "Duet", "새 편곡"]) {
    const alt = longTitle + " (" + label + ")";
    checkEdition(longTitle, alt, false);
    checkEdition(alt, longTitle, false);
    checkEdition(alt, longTitle + " - " + label, true);
  }
  for (const tail of ["-FR", " - ES", " PT", " live", " Radio-Edit"]) {
    checkEdition(longTitle, longTitle + tail, false);
  }
  const korean = "우리가 함께 걸었던 아름다운 바닷길";
  for (const tail of ["라이브", "커버", "리믹스", "어쿠스틱", "영어버전", "ライブ", "カバー", "日本語版"]) {
    checkEdition(korean, korean + tail, false);
    checkEdition(korean + tail, korean + " (" + tail + ")", true);
    if (tail !== "리믹스") {
      checkEdition(korean + tail, korean.replace("우리가", "우리") + " (" + tail + ")", true);
    }
  }
  checkEdition(korean + "한국어버전", korean + "일본어버전", false);
  checkEdition(longTitle + " (feat. Lake)", longTitle + " (feat. Lake) [FR]", false);
});

test("nested and adjacent qualifiers retain the language, venue, year and named mix", () => {
  for (const [left, right] of [
    ["(FR)", "(ES)"], ["FR", "ES"], ["[FR]", "- ES"], ["(Clean)", "(Explicit)"],
    ["(Live at Hall 1)", "(Live at Hall 2)"], ["(Live at Hall (2020))", "(Live at Hall (2024))"],
    ["[Live (Hall 1)]", "[Live (Hall 2)]"], ["- 2020 Remaster", "- 2024 Remaster"],
    ["2020 Remaster", "2024 Remaster"], ["Remastered 2020", "Remastered 2024"], ["2020 Remix", "2024 Remix"],
    ["Harbor Remix", "Harbour Remix"], ["(Harbor Remix)", "(Harbour Remix)"],
    ["Harbor (Remix)", "Harbour [Remix]"], ["Harbor Remix", "[Harbour Remix]"],
    ["Harbor (Club Mix)", "Harbour (Club Mix)"], ["Winter Club Mix", "Summer (Club Mix)"],
    ["Harbor Mix 2024", "Harbour Mix 2024"], ["Harbor Mix - 2021", "Harbour Mix - 2021"],
    ["Chapter 1 (2)", "Chapter 12"],
    ["Part II", "Pt. III"], ["Vol. IX", "Vol. XI"],
    ["Original Mix", "Extended Mix"], ["Winter Club Mix", "Summer Club Mix"], ["Winter Club Mix", "(Summer Club Mix)"],
  ]) {
    for (const tail of ["", " Live", " Live 2024", " [Live]", " - (Live)", " – [Radio Edit]", " — (Live)", "-[Live]", "(Live)"]) {
      checkEdition(longTitle + " " + left + tail, longTitle + " " + right + tail, false);
    }
  }
  checkEdition(longTitle + " (FR) Live Session", longTitle + " (ES) Live Session", false);
  checkEdition(longTitle + " (Live at Hall A) HD", longTitle + " (Live at Hall B) HD", false);
  checkEdition(longTitle + " Harbor Mix Live Session", longTitle + " Harbour Mix Live Session", false);
  checkEdition(longTitle + " Harbor Mix Extended", longTitle + " Harbour Mix Extended", false);
  checkEdition("Stay Alive", "Stay A (Live)", false);
});

test("minor spelling and spacing differences are distinct from edition changes", () => {
  const typo = longTitle.replace("village", "vilage");
  for (const [left, right] of [
    ["", ""], [" (feat. Lake)", " [ft. Lake]"], [" (Live)", " - Live"], [" Live", " (Live)"],
    [" Radio Edit", " [Radio Edit]"], [" (Pt. 1)", " - Part 1"], [" Radio-Edit", " - Radio Edit"],
  ]) checkEdition(longTitle + left, typo + right, true);
  for (const [left, right] of [
    ["The Long Way Radio Edit", "The Long Wy Radio Edit"], ["The Long Way Radio Edit", "The Long Wy (Radio Edit)"],
    ["The Long Road (Extended Mix)", "The Long Road Extended Mix"],
    ["The Long Road Winter Club Mix", "The Long Road (Winter Club Mix)"],
    ["The Long Road (Extended Edit)", "The Long Rod Extended Edit"],
    ["Come Clean", "ComeClean"], ["Piano Man", "Pianoman"],
    ["Mix It Up Tonight", "Mix It Up Tonigt"], ["바닷가의 추억 피아노버전", "바닷가의 추억피아노버전"],
    ["10,000 Hours", "10000 Hours"], ["1,000,000 Stars", "1000000 Stars"],
    ["10.000 Hours", "10000 Hours"], ["Come Clean (Live)", "ComeClean (Live)"],
    ["Quiet Road (Pt. II)", "Quiet Road - Part II"],
    ["A Short Ride Home", "A Short Ride Hme"], ["A Clean Window", "A Clean Windoe"],
  ]) checkEdition(left, right, true);
  // If the mix name could start on either side of the bracket, require
  // a matching name rather than guessing which word is an artist.
  checkEdition("The Long Road (Extended Mix)", "The Long Rod Extended Mix", false);
  checkEdition("One - On the way back from the festival", "Two (On the way back from the festival)", false);
});

test("an exact artist takes priority over a hit for a guest, despite rounded duration", () => {
  const solo = { ...lyrics, artistName: "Alice", duration: 90.3 };
  const featured = { ...lyrics, artistName: "Bob feat. Alice", duration: 90 };
  for (const pair of [[solo, featured], [featured, solo]]) {
    assert.equal(chooseSyncedLyrics(pair, { ...input, artist: "Alice" }).artist, "Alice");
  }
});

test("guest credits do not hide a different guest or a recording suffix", () => {
  const candidate = { ...track, name: "Home (feat. Bob)" };
  assert.equal(chooseSpotifyTrack([candidate], { ...query, title: "Home (feat. Alice)" }), null);
  assert.equal(chooseSpotifyTrack([candidate], { ...query, title: "Home [ft. Bob]" }), candidate);
  for (const name of ["Home - feat. Alice - Live", "Home (feat. Bob) (Live)", "Home - feat. Alice (Live)"]) {
    assert.equal(chooseSpotifyTrack([{ ...track, name }], { ...query, title: "Home" }), null);
  }
});

test("language and numbered recording labels normalize aliases without merging distinct releases", () => {
  for (const [title, name, expected] of [
    ["Home (Japanese Ver.)", "Home - Japanese Version", true],
    ["Home, Pt. 2", "Home (Part 2)", true],
    ["Home (한국어 Ver.)", "Home (일본어 Ver.)", false],
    ["Home (한국어 버전)", "Home (일본어 버전)", false],
  ]) {
    const variant = { ...track, name };
    assert.equal(chooseSpotifyTrack([variant], { ...query, title }), expected ? variant : null);
  }
});

test("a single artist search still ranks the complete Spotify credits first", () => {
  const solo = { ...lyrics, artistName: "Alice", duration: 90 };
  const duo = { ...lyrics, artistName: "Alice & Bob", duration: 91.9 };
  const lookup = { ...input, artist: "Alice", artists: ["Alice", "Bob"] };
  assert.equal(chooseSyncedLyrics([solo, duo], lookup).artist, "Alice & Bob");
  const band = { ...track, artists: [{ name: "Alice" }, { name: "Bob" }], duration_ms: 91_000 };
  const artist = { ...track, artists: [{ name: "Alice" }] };
  assert.equal(chooseSpotifyTrack([artist, band], { ...query, artist: "Alice, Bob" }), band);
});

test("the same guest can move between the title and artist list, while conflicting credits never match", () => {
  const wanted = { ...query, title: "Home (feat. Alice)", artist: "Lead" };
  const wrong = { ...track, name: "Home", artists: [{ name: "Lead" }, { name: "Bob" }] };
  const right = { ...wrong, artists: [{ name: "Lead" }, { name: "Alice" }], duration_ms: 91_000 };
  assert.equal(chooseSpotifyTrack([wrong, right], wanted), right);
  assert.equal(chooseSpotifyTrack([wrong], wanted), null);
  assert.equal(chooseSpotifyTrack([right], { ...wanted, artist: "Lead, Alice" }), right);
  const reversed = { ...right, artists: [...right.artists].reverse() };
  assert.equal(chooseSpotifyTrack([reversed], { ...query, title: "Home", artist: "Lead, Alice" }), reversed);
  assert.equal(chooseSpotifyTrack([reversed, right], wanted), right);
});

test("punctuation inside one Spotify band name does not create an individual artist", () => {
  const band = { ...track, artists: [{ name: "North, Moon & Sun" }] };
  const other = { ...track, artists: [{ name: "North, Sea & Clouds" }] };
  const wanted = { ...query, artist: band.artists[0].name };
  assert.equal(chooseSpotifyTrack([other], wanted), null);
  assert.equal(chooseSpotifyTrack([other, band], wanted), band);
  const dual = { ...input, artist: "North", artists: [wanted.artist] };
  assert.equal(chooseSyncedLyrics([{ ...lyrics, artistName: other.artists[0].name }], dual), null);
  assert.equal(chooseSyncedLyrics([{ ...lyrics, artistName: wanted.artist }], dual).artist, wanted.artist);
});

test("a guest alone cannot substitute for the lead artist and a shared guest cannot hide a title mismatch", () => {
  const wanted = { ...query, title: "One (feat. Somebody)", artist: "Lead" };
  assert.equal(chooseSpotifyTrack([{ ...track, name: "One", artists: [{ name: "Somebody" }] }], wanted), null);
  const input = { title: wanted.title, artist: wanted.artist, duration: 90 };
  const good = { ...lyrics, name: "One", artistName: "Lead", duration: 90.5 };
  const wrong = { ...lyrics, name: "Two (feat. Somebody)", artistName: "Lead" };
  assert.equal(chooseSyncedLyrics([wrong], input), null);
  assert.equal(chooseSyncedLyrics([wrong, good], input).title, "One");
  assert.equal(chooseSyncedLyrics([{ ...good, artistName: "Somebody" }], input), null);
});

test("a complete band label can be the primary artist of a collaboration", () => {
  const name = "North, Moon & Sun";
  const collab = { ...track, artists: [{ name }, { name: "Lake" }] };
  assert.equal(chooseSpotifyTrack([collab], { ...query, artist: name }), collab);
  assert.equal(chooseSyncedLyrics([{ ...lyrics, artistName: name }], { ...input, artists: [name, "Lake"] }).artist, name);
});

test("a long common version label never substitutes for a matching base title", () => {
  const search = { ...input, title: "One (feat. Lake) - Acoustic" };
  const wrong = { ...lyrics, name: "Two - Acoustic" };
  const right = { ...lyrics, name: "One - Acoustic", duration: 91.9 };
  assert.equal(chooseSyncedLyrics([wrong, right], search).title, right.name);
  assert.equal(chooseSyncedLyrics([wrong], search), null);
  assert.equal(chooseSpotifyTrack([{ ...track, name: "Two - Acoustic" }], { ...query, title: search.title }), null);
});

test("band names stay intact when a guest is omitted but one credit cannot mask another", () => {
  const band = "North, Moon & Sun";
  const result = { ...track, artists: [{ name: band }] };
  const request = { ...query, artist: band, title: query.title + " (feat. Lake)" };
  assert.equal(chooseSpotifyTrack([result], request), result);
  const song = { ...input, artists: ["Alice", "Bob"], title: "Home (feat. Bob)" };
  const other = { ...lyrics, artistName: "Alice Bob", name: "Home (feat. Carol)" };
  assert.equal(chooseSyncedLyrics([other], song), null);
});

test("music apps may use different separators for the same collaborators", () => {
  const duo = { ...track, artists: [{ name: "Alice" }, { name: "Bob" }] };
  for (const artist of ["Alice x Bob", "Bob × Alice", "Alice & Bob", "Alice, Bob", "Alice Bob"]) {
    assert.equal(chooseSpotifyTrack([duo], { ...query, artist }), duo);
  }
});

test("explicit feature markers take precedence over punctuation or a final X inside an artist name", () => {
  for (const lead of ["North, Moon & Sun", "Blue Star X", "지구와 달"]) {
    const duo = { ...track, artists: [{ name: lead }, { name: "Lake" }] };
    const single = { ...duo, artists: [{ name: lead }] };
    const request = { ...query, artist: lead + " feat. Lake" };
    assert.equal(chooseSpotifyTrack([single, duo], request), duo);
    assert.equal(chooseSpotifyTrack([duo], { ...query, artist: "Lake ft. " + lead }), duo);
  }
});

test("a guest may be listed in the artist field and omitted from only one title", () => {
  const candidate = {
    ...track, artists: ["Lead", "Alice", "Bob"].map(name => ({ name })), name: "Home (feat. Bob)",
  };
  const request = { ...query, title: "Home (feat. Alice & Bob)", artist: "Lead" };
  assert.equal(chooseSpotifyTrack([candidate], request), candidate);
  assert.equal(chooseSpotifyTrack([{ ...candidate, name: "Home (feat. Carol)" }], request), null);
});

test("bracketed credits and a leading X in a band are preserved together", () => {
  for (const artist of ["Lead (feat. Lake)", "Lead [ft. Lake]", "Lead feat. Lake"]) {
    const pair = { ...track, artists: [{ name: "Lead" }, { name: "Lake" }] };
    assert.equal(chooseSpotifyTrack([pair], { ...query, artist }), pair);
  }
  const triple = { ...track, artists: ["Lead", "X Group", "Lake"].map(name => ({ name })) };
  const similar = { ...track, artists: [{ name: "Lead" }, { name: "Group" }] };
  assert.equal(chooseSpotifyTrack([similar], { ...query, artist: "Lead & X Group" }), null);
  assert.equal(chooseSpotifyTrack([triple], { ...query, artist: "Lead & X Group feat. Lake" }), triple);
});

test("an explicit guest cannot be swapped with the lead artist", () => {
  const wanted = { ...query, title: "Home (feat. Guest)", artist: "Lead" };
  const reversed = { ...track, name: "Home (feat. Lead)", artists: [{ name: "Guest" }] };
  const correct = { ...track, name: wanted.title, artists: [{ name: wanted.artist }], duration_ms: 91_000 };
  assert.equal(chooseSpotifyTrack([reversed], wanted), null);
  assert.equal(chooseSpotifyTrack([reversed, correct], wanted), correct);
});

test("explicit roles are compared even when the guest is in the media artist field", () => {
  const wanted = { ...query, title: "Home", artist: "Lead (feat. Guest)" };
  const reversed = { ...track, name: "Home (feat. Lead)", artists: [{ name: "Guest" }] };
  const correct = { ...track, name: "Home (feat. Guest)", artists: [{ name: "Lead" }] };
  assert.equal(chooseSpotifyTrack([reversed], wanted), null);
  assert.equal(chooseSpotifyTrack([reversed, correct], wanted), correct);
  const candidate = { ...lyrics, name: "Home", artistName: "Guest feat. Lead" };
  assert.equal(chooseSyncedLyrics([candidate], { ...input, title: "Home (feat. Guest)", artists: ["Lead"] }), null);
});

test("guest markers, symbols and presentation selectors keep complete artist lists intact", () => {
  const solo = { ...track, artists: [{ name: "Blue Star X" }] };
  const duo = { ...track, artists: [...solo.artists, { name: "!!!" }] };
  assert.equal(chooseSpotifyTrack([solo, duo], { ...query, artist: "Blue Star X feat. !!!" }), duo);
  const symbols = { ...track, artists: [{ name: "!!!" }, { name: "+" }] };
  for (const artist of ["!!!, +", "!!! & +", "!!! feat. +"]) {
    assert.equal(chooseSpotifyTrack([symbols], { ...query, artist }), symbols, artist);
  }
  const heart = { ...track, artists: [{ name: "Solo" }, { name: "❤" }] };
  assert.equal(chooseSpotifyTrack([heart], { ...query, artist: "Solo & ❤️" }), heart);
  assert.equal(chooseSpotifyTrack([heart], { ...query, artist: "Solo" }), null);
});

test("FT at the beginning of a name is not a featured-artist delimiter", () => {
  const artist = "FT Harbor";
  const group = { ...track, artists: [{ name: artist }] };
  const other = { ...track, artists: [{ name: "Harbor" }] };
  assert.equal(chooseSpotifyTrack([other], { ...query, artist }), null);
  assert.equal(chooseSpotifyTrack([other, group], { ...query, artist }), group);
});
