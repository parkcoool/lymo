import { LanguageSchema } from "@lymo/schemas/shared";
import { z } from "genkit";

import { GroundedFactsSchema } from "@/shared/utils/groundedDraft";

export const InputSchema = z.object({
  trackInfo: z.object({
    title: z.string(),
    artists: z.string().array(),
    album: z.string().nullable(),
  }),
  lyrics: z.string().array(),
  config: z.object({ language: LanguageSchema }),
});

export const StreamSchema = z.string();
export const OutputSchema = z.object({
  value: z.string(),
  preview: z.string().nullable(),
  groundedFacts: GroundedFactsSchema,
  modelId: z.string().optional(),
});
