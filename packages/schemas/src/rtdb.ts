import { z } from "zod";

import {
  BaseStoryFieldsSchema as OriginalBaseStoryFieldsSchema,
  GeneratedStoryFieldsSchema as OriginalGeneratedStoryFieldsSchema,
} from "./doc";
import { errorCode } from "./error";
import { LanguageSchema } from "./shared";

const RequestMetadataSchema = z.object({
  ownerUid: z.string(),
  updatedAt: z.string(),
});

export const BaseStoryFieldsSchema = OriginalBaseStoryFieldsSchema.extend({
  userAvatar: OriginalBaseStoryFieldsSchema.shape.userAvatar.optional(),
  storyId: z.string(),
});

export const GeneratedStoryFieldsSchema = OriginalGeneratedStoryFieldsSchema.extend({
  sectionNotes: z.union([z.record(z.coerce.number(), z.string()), z.array(z.string().nullable())]),
  lyricTranslations: z.union([
    z.record(z.coerce.number(), z.string()),
    z.array(z.string().nullable()),
  ]),
});

const PendingMetadataSchema = RequestMetadataSchema.extend({
  status: z.literal("PENDING"),
  language: LanguageSchema,
});

export const StoryRequestSchema = z.union([
  PendingMetadataSchema.extend({ trackId: z.string() }),
  PendingMetadataSchema.extend({
    title: z.string(),
    artist: z.string(),
    durationInSeconds: z.number(),
  }),
  BaseStoryFieldsSchema.merge(GeneratedStoryFieldsSchema.partial())
    .merge(RequestMetadataSchema)
    .extend({ status: z.literal("IN_PROGRESS") }),
  RequestMetadataSchema.extend({
    status: z.literal("FINISHED"),
    storyId: z.string(),
  }),
  RequestMetadataSchema.extend({
    status: z.literal("FAILED"),
    errorCode,
  }),
]);
export type StoryRequest = z.infer<typeof StoryRequestSchema>;
