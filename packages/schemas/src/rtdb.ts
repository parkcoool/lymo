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
  // Only references reach the reader. The server verifies the owner's
  // matching request before accepting a reference, even after completion.
  review: z.object({
    openingVersion: z.string().optional(),
    previewVersion: z.string().optional(),
    lineMask: z.string().max(300).optional(),
  }).optional(),
  storyId: z.string(),
});

export const GeneratedStoryFieldsSchema = OriginalGeneratedStoryFieldsSchema.extend({
  sectionNotes: z.union([z.record(z.coerce.number(), z.string()), z.array(z.string().nullable())]),
  lyricTranslations: z.union([
    z.record(z.coerce.number(), z.string()),
    z.array(z.string().nullable()),
  ]),
});

export const StoryReadyFieldsSchema = z.object({
  overview: z.literal(true),
  lyricTranslations: z.literal(true),
  sectionBreaks: z.literal(true),
  sectionNotes: z.literal(true),
  wordNotes: z.literal(true),
}).partial();
export type StoryReadyFields = z.infer<typeof StoryReadyFieldsSchema>;

const StoryProgressFieldsSchema = GeneratedStoryFieldsSchema.partial().extend({
  overviewFull: z.string().optional(),
  sectionNotesFull: GeneratedStoryFieldsSchema.shape.sectionNotes.optional(),
  readyFields: StoryReadyFieldsSchema.optional(),
  sectionNotesStatus: z.enum(["IN_PROGRESS", "READY", "FAILED"]).optional(),
});
export type StoryProgressFields = z.infer<typeof StoryProgressFieldsSchema>;

const PendingMetadataSchema = RequestMetadataSchema.extend({
  status: z.literal("PENDING"),
  language: LanguageSchema,
});

export const StoryRequestSchema = z.union([
  PendingMetadataSchema.extend({
    trackId: z.string(),
    retrySectionNotes: z.literal(true).optional(),
    sectionNotesAttempt: z.string().uuid().optional(),
  }),
  PendingMetadataSchema.extend({
    title: z.string(),
    artist: z.string(),
    durationInSeconds: z.number(),
  }),
  BaseStoryFieldsSchema.merge(StoryProgressFieldsSchema)
    .merge(RequestMetadataSchema)
    .extend({ status: z.literal("IN_PROGRESS") }),
  RequestMetadataSchema.extend({
    status: z.literal("FINISHED"),
    storyId: z.string(),
    sectionNotesAttempt: z.string().uuid().optional(),
  }),
  RequestMetadataSchema.extend({
    status: z.literal("FAILED"),
    errorCode,
  }),
]);
export type StoryRequest = z.infer<typeof StoryRequestSchema>;
