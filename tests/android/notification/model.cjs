"use strict";

// This file is copied into a disposable Functions directory as its entry point.
if (process.env.FUNCTIONS_EMULATOR !== "true" || process.env.GCLOUD_PROJECT !== "demo-lymo") {
  throw new Error("Only use the demo-lymo emulator.");
}
const { appendFileSync, existsSync, readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const { ai } = require("./lib/apps/functions/src/config");
const { modelName } = require("./lib/apps/functions/src/config/aiModels");

// Only the isolated --check run shares this file between emulator workers.
// Observe the real subscriptions, leaving their snapshots and unsubscribe callbacks intact.
const events = resolve(__dirname, "../../fixture-events.log");
const requireOverlap = existsSync(events);
if (requireOverlap) {
  const { DocumentReference } = require("firebase-admin/firestore");
  const listen = DocumentReference.prototype.onSnapshot;
  DocumentReference.prototype.onSnapshot = function (next, ...rest) {
    if (this.parent.id !== "notificationJobs") return listen.call(this, next, ...rest);
    let recorded = false;
    return listen.call(this, snapshot => {
      const job = snapshot.data();
      if (!recorded && job?.attempt && !("result" in job)) {
        recorded = true;
        appendFileSync(events, "joined " + job.attempt + "\n");
      }
      next(snapshot);
    }, ...rest);
  };
}

async function waitForOverlap() {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const attempts = readFileSync(events, "utf8").split("\n").filter(event => event.startsWith("joined "));
    if (attempts.length === 2 && attempts[0] === attempts[1]) {
      appendFileSync(events, "overlap\n");
      return;
    }
    await delay(50);
  }
  throw new Error("Expected two requests to join the same pending notification");
}

ai.generate = async ({ model, prompt }) => {
  const { trackInfo, lyrics } = JSON.parse(prompt);
  const lyricQuote = "I lend the river my last worry";
  if (model !== modelName("notification") || trackInfo?.title !== "달빛 산책" || !lyrics.includes(lyricQuote)) {
    throw new Error("Unexpected notification fixture request");
  }
  if (requireOverlap) appendFileSync(events, "generate\n");
  else console.log("LYMO_FIXTURE_INSIGHT");
  await delay(1500);
  if (requireOverlap) await waitForOverlap();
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
