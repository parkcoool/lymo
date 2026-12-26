"use strict";

// This file is copied into a disposable Functions directory as its entry point.
if (process.env.FUNCTIONS_EMULATOR !== "true" || process.env.GCLOUD_PROJECT !== "demo-lymo") {
  throw new Error("Only use the demo-lymo emulator.");
}
const { ai } = require("./lib/apps/functions/src/config");
const { modelName } = require("./lib/apps/functions/src/config/aiModels");

ai.generate = async ({ model, prompt }) => {
  const { trackInfo, lyrics } = JSON.parse(prompt);
  const lyricQuote = "I lend the river my last worry";
  if (model !== modelName("notification") || trackInfo?.title !== "달빛 산책" || !lyrics.includes(lyricQuote)) {
    throw new Error("Unexpected notification fixture request");
  }
  console.log("LYMO_FIXTURE_INSIGHT");
  await new Promise(resolve => setTimeout(resolve, 1500));
  return {
    text: JSON.stringify({
      lyric: {
        message: "강물에 빌려준 걱정은 나중에 돌려받아도 괜찮다는 뜻일까요?",
        lyricQuote, scores: { trivia: 82, depth: 95, impact: 85 },
      },
      external: null,
    }),
  };
};

module.exports = require("./lib/apps/functions/src/index.js");
