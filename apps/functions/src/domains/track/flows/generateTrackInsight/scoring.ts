import { InsightScores } from "@lymo/schemas/doc";

export const SCORE_THRESHOLD = 60;

export function insightScore(scores: InsightScores) {
  return scores.trivia * 0.5 + scores.depth * 0.3 + scores.impact * 0.2;
}
