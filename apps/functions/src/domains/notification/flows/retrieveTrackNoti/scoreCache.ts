import { GenerationMetadata, InsightScoreCacheSchema } from "@lymo/schemas/doc";
import { Language } from "@lymo/schemas/shared";

import { aiModels } from "@/config/aiModels";

export function insightScoreKey(language: Language, supportsSources: boolean | undefined) {
  return `${language}${supportsSources ? "WithSources" : "LyricsOnly"}` as const;
}

export function readInsightScores(track: { insightScores?: unknown }, key: ReturnType<typeof insightScoreKey>) {
  const scores = track.insightScores;
  if (typeof scores !== "object" || scores === null || !(key in scores)) return null;
  // Legacy shared scores did not record either language or source capability.
  const parsed = InsightScoreCacheSchema.safeParse((scores as Record<string, unknown>)[key]);
  if (!parsed.success) return null;

  const { generation } = parsed.data;
  const model = aiModels.notification;
  if (
    generation.modelId !== model.modelId ||
    generation.provider !== model.provider ||
    generation.providerRoute !== model.providerRoute ||
    generation.promptVersion !== model.promptVersion
  ) return null;
  return parsed.data.scores;
}

export function canCacheInsight(supportsSources: boolean | undefined, generation: GenerationMetadata) {
  // A lyrics-only fallback says nothing about the quality of a future grounded fact.
  return !supportsSources || Boolean(generation.groundedFacts?.length);
}
