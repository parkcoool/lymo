import { createHash } from "node:crypto";
import { createRequire } from "node:module";

import admin from "firebase-admin";

const { aiModels } = createRequire(import.meta.url)("../lib/apps/functions/src/config/aiModels.js");

const [title = "달빛 산책", artist = "예시 가수", duration = "60"] = process.argv.slice(2);
const durationInSeconds = Number(duration);
const metadata = { title: title.trim(), artist: artist.trim(), durationInSeconds };
if (
  metadata.title.length < 1 || metadata.title.length > 200 ||
  metadata.artist.length < 1 || metadata.artist.length > 200 ||
  !Number.isInteger(durationInSeconds) || durationInSeconds < 4 || durationInSeconds > 3600
) {
  throw new Error("Usage: node apps/functions/scripts/seed-demo.mjs [title] [artist] [duration in whole seconds]");
}

// Always use the local emulator. The Admin SDK bypasses the test project's client rules.
process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
const db = admin.firestore(admin.initializeApp({ projectId: "demo-lymo" }));
const id = createHash("sha256").update(JSON.stringify(metadata)).digest("hex").slice(0, 24);
const trackId = `demo-${id}`;
const cacheId = createHash("sha256")
  .update(JSON.stringify([metadata.title, metadata.artist, metadata.durationInSeconds]))
  .digest("hex");
const createdAt = new Date().toISOString();
const summary = {
  title: metadata.title,
  artists: [metadata.artist],
  album: "개발용 예시",
  albumArt: "",
  durationInSeconds,
  publishedAt: null,
  createdAt,
  stats: { favoriteCount: 0, viewCount: 0 },
  storyCount: 2,
  scores: { trivia: 0, depth: 0, impact: 0 },
};
const disabledInsight = { scores: summary.scores, generation: aiModels.notification };
const insightScores = {
  koLyricsOnly: disabledInsight,
  enLyricsOnly: disabledInsight,
  koWithSources: disabledInsight,
  enWithSources: disabledInsight,
};
const lyrics = [
  { text: "달빛 아래 천천히 걷는다", start: 0, end: 2 },
  { text: "잠든 거리의 불빛을 세어 본다", start: 2, end: durationInSeconds },
];

try {
  const track = db.collection("tracks").doc(trackId);
  await db.runTransaction(async (transaction) => {
    const stories = ["ko", "en"].map((language) => db.collection("stories").doc(`${trackId}-${language}`));
    const [existingTrack, ...existingStories] = await transaction.getAll(track, ...stories);
    transaction.set(db.collection("retrieveTrackCaches").doc(cacheId), {
      ...metadata,
      trackId,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    if (existingTrack.exists) {
      transaction.set(track, { insightScores }, { merge: true });
    } else {
      transaction.set(track, { ...summary, lyrics: { lrclib: lyrics }, insightScores });
      transaction.set(db.collection("trackSummaries").doc(trackId), summary);
    }

    for (const [index, language] of ["ko", "en"].entries()) {
      if (existingStories[index].exists) {
        transaction.set(stories[index], { userId: "bot" }, { merge: true });
        continue;
      }
      transaction.set(stories[index], {
        trackId,
        trackTitle: metadata.title,
        trackArtists: summary.artists,
        trackAlbum: summary.album,
        trackAlbumArt: summary.albumArt,
        userId: "bot",
        userName: "Lymo",
        userAvatar: null,
        language,
        lyricsProvider: "lrclib",
        updatedAt: createdAt,
        stats: { favoriteCount: 0, viewCount: 0 },
        overview: language === "ko" ? "달빛 아래의 산책을 담은 예시입니다." : "A sample about a walk under the moon.",
        sectionBreaks: [],
        sectionNotes: [null],
        lyricTranslations: language === "ko" ? [null, null] : [
          "I walk slowly under the moon.",
          "I count the lights on the sleeping street.",
        ],
        wordNotes: [],
      });
    }
  });
  console.log(`Demo track: ${trackId}`);
} finally {
  await db.terminate();
}
