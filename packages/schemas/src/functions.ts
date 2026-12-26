import { z } from "zod";

import { BucketSchema, GenerationMetadataSchema, TrackSchema } from "./doc";
import { errorCode } from "./error";
import { LanguageSchema, ReactionEmojiSchema } from "./shared";

// ==============================
// 공통 스키마
// ==============================
const CommonOutputSchema = <T extends z.ZodTypeAny>(schema: T) =>
  z.union([
    z.object({
      success: z.literal(true),
      data: schema,
    }),

    z.object({
      success: z.literal(false),
      error: errorCode,
      message: z.string().optional(),
    }),
  ]);

// ==============================
// retrieveTrack 관련 스키마
// ==============================
export const TrackIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const StoryIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
export const TrackSearchSchema = z.object({
  title: z.string().trim().min(1).max(200),
  artist: z.string().trim().min(1).max(200),
  durationInSeconds: z.number().finite().positive().max(60 * 60),
});
export type TrackSearch = z.infer<typeof TrackSearchSchema>;
export const RetrieveTrackInputSchema = z.union([
  z.object({ trackId: TrackIdSchema }).strict(),
  TrackSearchSchema.strict(),
]);
export type RetrieveTrackInput = z.infer<typeof RetrieveTrackInputSchema>;

export const RetrieveTrackOutputSchema = CommonOutputSchema(
  z.object({
    id: z.string(),
    data: TrackSchema,
  })
);
export type RetrieveTrackOutput = z.infer<typeof RetrieveTrackOutputSchema>;

// ==============================
// retrieveTrackNoti 관련 스키마
// ==============================
export const RetrieveTrackNotiInputSchema = TrackSearchSchema.extend({
  language: LanguageSchema,
  datetime: z.string().max(80).optional(),
  weather: z.string().max(80).optional(),
  supportsSources: z.boolean().optional(),
}).strict();
export type RetrieveTrackNotiInput = z.infer<typeof RetrieveTrackNotiInputSchema>;

export const RetrieveTrackNotiOutputSchema = CommonOutputSchema(
  z.object({
    trackId: TrackIdSchema,
    message: z.string().min(1).max(100),
    generation: GenerationMetadataSchema.optional(),
  }).nullable()
);
export type RetrieveTrackNotiOutput = z.infer<typeof RetrieveTrackNotiOutputSchema>;

const StoryRequestOptions = {
  language: LanguageSchema,
  retry: z.boolean().optional(),
};
export const RequestStoryInputSchema = z.union([
  z.object({
    trackId: TrackIdSchema,
    language: LanguageSchema,
    retrySectionNotes: z.literal(true),
    sectionNotesAttempt: z.string().uuid(),
  }).strict(),
  z.object({ trackId: TrackIdSchema, ...StoryRequestOptions }).strict(),
  TrackSearchSchema.extend(StoryRequestOptions).strict(),
]);
export const RequestStoryOutputSchema = z.object({ requestId: z.string() });
export type RequestStoryInput = z.infer<typeof RequestStoryInputSchema>;
export type RequestStoryOutput = z.infer<typeof RequestStoryOutputSchema>;

export const SetFavoriteInputSchema = z.object({ storyId: StoryIdSchema, favorite: z.boolean() }).strict();
export const SetFavoriteOutputSchema = z.object({ favorite: z.boolean(), favoriteCount: z.number() });
export type SetFavoriteInput = z.infer<typeof SetFavoriteInputSchema>;
export type SetFavoriteOutput = z.infer<typeof SetFavoriteOutputSchema>;

export const RecordStoryViewInputSchema = z.object({ storyId: StoryIdSchema }).strict();
export const RecordStoryViewOutputSchema = z.object({ viewCount: z.number() });
export type RecordStoryViewInput = z.infer<typeof RecordStoryViewInputSchema>;
export type RecordStoryViewOutput = z.infer<typeof RecordStoryViewOutputSchema>;

const ReactionInputFields = z.object({
  storyId: StoryIdSchema,
  timestampInSeconds: z.number().finite().nonnegative().max(60 * 60),
  operationId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
});
export const CreateReactionInputSchema = z.discriminatedUnion("type", [
  ReactionInputFields.extend({ type: z.literal("emoji"), content: ReactionEmojiSchema }).strict(),
  ReactionInputFields.extend({ type: z.literal("comment"), content: z.string().trim().min(1).max(300) }).strict(),
]);
export const CreateReactionOutputSchema = z.object({ bucketId: z.string(), bucket: BucketSchema });
export type CreateReactionInput = z.infer<typeof CreateReactionInputSchema>;
export type CreateReactionOutput = z.infer<typeof CreateReactionOutputSchema>;
