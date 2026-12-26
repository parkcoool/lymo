import { LanguageSchema } from "@lymo/schemas/shared";
import { z } from "genkit";

import { GroundedFactsSchema } from "@/shared/utils/groundedDraft";

export const InputSchema = z.object({
  trackInfo: z.object({
    title: z.string(),
    artists: z.string().array(),
    album: z.string().nullable(),
  }),
  lyrics: z.array(z.array(z.string())),
  config: z.object({ language: LanguageSchema }),
});

export const StreamSchema = z.object({
  sectionIndex: z.number().int().nonnegative(),
  text: z.string().nullable(),
});

export const OutputSchema = z.object({
  value: z.string().nullable().array(),
  preview: z.string().nullable().array(),
  groundedFacts: GroundedFactsSchema,
  modelId: z.string().optional(),
});
