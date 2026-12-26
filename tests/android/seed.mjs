import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import admin from "firebase-admin";

// Only use a local demo project. No account, external lyrics, model or audio is needed.
process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
const db = admin.firestore(admin.initializeApp({ projectId: "demo-lymo" }));
const { trackSummary } = createRequire(import.meta.url)("../../apps/functions/lib/apps/functions/src/shared/tools/trackSummary.js");
const seed = fileURLToPath(new URL("../../apps/functions/scripts/seed-demo.mjs", import.meta.url));
const examples = [
  ["파도의 안쪽", "연안선", "수평선 너머", "covers/ocean.jpg"],
  ["여름 우체국", "우편함", "세 번째 엽서", "covers/petal.jpg"],
  ["작은 궤도", "느린 위성", "짧은 여행", "covers/orbit.jpg"],
  ["달빛 산책", "예시 가수", "강 너머의 밤", "session/moon.jpg"],
];

const reader = process.argv.includes("--reader");
if (reader) examples.push(["Rain Archive", "Window Seat", "호수의 기억", "covers/orbit.jpg"]);

const lines = [
  ["My shadow waits by the railing", "난간 곁에 그림자가 기다려"],
  ["I lend the river my last worry", "마지막 걱정을 강물에 빌려줘"],
  ["A bus folds up its yellow light", "버스가 노란 불빛을 접어 가고"],
  ["The moon walks home with me", "달이 나와 함께 집으로 걸어가"],
  ["One window glows across the water", "물 건너 창문 하나가 빛나"],
  ["I count the steps I used to rush", "서두르던 발걸음을 세어 봐"],
  ["The bridge is shorter when I listen", "귀를 기울이면 다리가 짧아져"],
  ["Tonight the long way feels like home", "오늘은 먼 길도 집처럼 느껴져"],
];

try {
  for (const [title, artist, album, cover] of examples) {
    const isPlain = reader && title === "Rain Archive";
    const output = execFileSync(process.execPath, [seed, title, artist, isPlain ? "300" : "60"], { encoding: "utf8" });
    const trackId = output.match(/Demo track: (demo-[a-f0-9]+)/)?.[1];
    if (!trackId) throw new Error("Missing local fixture id");
    const albumArt = "data:image/jpeg;base64," + readFileSync(new URL(cover, import.meta.url)).toString("base64");
    const track = db.doc(`tracks/${trackId}`);
    const isWalk = cover === "session/moon.jpg";
    const batch = db.batch();
    const plain = Array.from({ length: 128 }, (_, index) => ({
      text: "Window " + (index + 1) + " holds the afternoon rain" + (index % 5 === 0 ? " and all the colors we left on the bus" : ""),
      start: 0, end: 0,
    }));
    const properties = {
      album, albumArt,
      ...(isPlain && { lyricsTiming: "plain", lyrics: { lrclib: plain } }),
      // The ordinary seed suppresses notifications with a cached score of zero.
      ...(isWalk && process.argv.includes("--notification") && { insightScores: {} }),
      ...(isWalk && { lyrics: { lrclib: lines.map(([text], i) => ({ text, start: i * 7.5, end: (i + 1) * 7.5 })) } }),
    };
    batch.update(track, properties);
    batch.set(db.doc(`trackSummaries/${trackId}`), trackSummary({ ...(await track.get()).data(), ...properties }));
    for (const language of ["ko", "en"]) {
      const ko = language === "ko";
      const description = isWalk
        ? "하루가 끝나고 강변을 돌아 집으로 가는 길입니다. 화자는 걱정을 강물에 잠시 맡기고, 늘 서둘러 건너던 다리 위에서 자기 발소리에 귀를 기울입니다."
        : `‘${title}’ 화면을 확인하기 위한 가상 곡입니다.`;
      batch.update(db.doc(`stories/${trackId}-${language}`), {
        trackAlbum: album, trackAlbumArt: albumArt,
        overview: ko ? description : "A short sample for the local player.",
        ...(isPlain && {
          overview: "비 오는 날의 창문마다 다른 오후를 떠올려요.",
          sectionBreaks: Array.from({ length: 15 }, (_, index) => (index + 1) * 8 - 1),
          sectionNotes: Array.from({ length: 16 }, (_, index) => index === 15
            ? "한 줄 위의 해설이 화면보다 길어도 노래의 첫 줄을 찾을 수 있어야 해요. ".repeat(18)
            : (index + 1) + "번째 풍경을 다시 떠올립니다."),
          lyricTranslations: plain.map((_, index) => ko ? (index + 1) + "번째 유리창에 오후의 비가 맺혀" : null),
          wordNotes: [],
        }),
        ...(isWalk && {
          sectionBreaks: [3],
          lyricTranslations: lines.map(([, translation]) => ko ? translation : null),
          sectionNotes: ko
            ? ["걱정을 강물에 ‘빌려준다’는 말에는 잠깐 내려놓는 것만으로도 충분하다는 마음이 담겨 있어요.",
              "길의 길이는 그대로지만, 발소리를 듣는 사이 마음이 가벼워졌어요."]
            : ["The river carries a worry for a little while.", "Listening changes the walk home."],
          wordNotes: [{ lyricIndex: 1, word: "lend", note: ko ? "돌려받을 수 있게 잠시 빌려주다" : "To give temporarily." }],
        }),
      });
    }
    await batch.commit();
    console.log(trackId, title);
  }
} finally {
  await db.terminate();
}
