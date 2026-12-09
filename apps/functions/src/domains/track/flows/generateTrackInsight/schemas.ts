import { GenerationMetadataSchema, InsightScoresSchema } from "@lymo/schemas/doc";
import { LanguageSchema } from "@lymo/schemas/shared";
import { z } from "genkit";

export const InputSchema = z.object({
  trackInfo: z.object({
    title: z.string(),
    artists: z.string().array(),
    album: z.string().nullable(),
  }),
  lyrics: z.string(),
  config: z.object({
    language: LanguageSchema,
    datetime: z.string().optional(),
    weather: z.string().optional(),
    supportsSources: z.boolean().optional(),
  }),
});

export const ExternalCandidateSchema = z.object({
  message: z.string().trim().min(1).max(100),
  scores: InsightScoresSchema,
});
export const LyricCandidateSchema = ExternalCandidateSchema.extend({
  lyricQuote: z.string().trim().min(1).max(160),
});

export const InsightDraftSchema = z.object({
  lyric: z.unknown(),
  external: z.unknown(),
});

export const OutputSchema = ExternalCandidateSchema.extend({
  message: ExternalCandidateSchema.shape.message.nullable(),
  generation: GenerationMetadataSchema,
});
