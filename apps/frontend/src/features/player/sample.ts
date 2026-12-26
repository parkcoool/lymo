import type { Track } from "@lymo/schemas/doc";

import { sampleId } from "@/entities/library/openEntry";
import type { PlayableStory } from "@/entities/story/utils/storyPresentation";

// An original, silent walkthrough. It never calls the catalog, model or social APIs.
const lines = [
  ["My shadow waits by the railing", "난간 곁에 내 그림자가 기다려"],
  ["I lend the river my last worry", "마지막 걱정을 강물에 빌려줘"],
  ["A bus folds up its yellow light", "버스가 노란 불빛을 접어 가고"],
  ["The moon walks home with me", "달이 나와 함께 집으로 걸어가"],
  ["One window glows across the water", "물 건너 창문 하나가 빛나"],
  ["I count the steps I used to rush", "서두르던 발걸음을 세어 봐"],
  ["The bridge is shorter when I listen", "귀를 기울이면 다리가 짧아져"],
  ["Tonight the long way feels like home", "오늘은 먼 길도 집처럼 느껴져"],
];
const stats = { favoriteCount: 0, viewCount: 0 };
const createdAt = "2026-12-01T00:00:00Z";

export const sampleTrack: { id: string; data: Track } = {
  id: sampleId,
  data: {
    title: "달빛 산책", artists: ["예시 가수"], album: "강 너머의 밤", albumArt: "",
    lyrics: { lrclib: lines.map(([text], index) => ({ text, start: index * 4, end: (index + 1) * 4 })) },
    durationInSeconds: lines.length * 4, createdAt, publishedAt: null, stats, storyCount: 0,
  },
};

export const sampleStory: PlayableStory = {
  id: sampleId + "-ko",
  data: {
    userId: "sample", userName: "Lymo", userAvatar: null, language: "ko", lyricsProvider: "lrclib",
    updatedAt: createdAt, stats,
    overview: "집으로 가는 길에 걱정을 강물에 잠시 맡겨요. 늘 서둘러 건너던 다리에서 비로소 자기 발소리가 들리기 시작해요.",
    lyricTranslations: lines.map(([, translation]) => translation),
    sectionBreaks: [3],
    sectionNotes: [
      "걱정을 버리지 않고 ‘빌려준다’고 해요. 잠깐 내려놓는 것만으로도 충분하다는 마음이 느껴져요.",
      "다리가 짧아진 것처럼 느껴져요. 발소리에 귀를 기울이는 사이 마음이 가벼워진 거예요.",
    ],
    sectionNotesStatus: "READY",
    wordNotes: [
      { lyricIndex: 1, word: "lend", note: "나중에 돌려받을 생각으로 잠시 빌려주다" },
      { lyricIndex: 2, word: "folds up", note: "접어 넣다. 여기서는 버스 불빛이 점점 작아지는 모습이에요." },
      { lyricIndex: 5, word: "used to", note: "예전에는 자주 그랬지만 지금은 달라졌다는 뜻이에요." },
      { lyricIndex: 7, word: "the long way", note: "지름길 대신 일부러 멀리 돌아가는 길" },
    ],
  },
};
