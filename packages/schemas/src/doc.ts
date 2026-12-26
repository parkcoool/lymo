import { z } from "zod";

import { errorCode } from "./error";
import {
  LanguageSchema,
  LyricSchema,
  LyricsProvider,
  LyricsProviderSchema,
  ReactionEmojiSchema,
  WordNoteSchema,
} from "./shared";

export const GroundedFactSchema = z.object({
  claim: z.string(),
  sources: z.object({ url: z.string().regex(/^https:\/\//u), title: z.string().optional() }).array(),
  sectionIndex: z.number().int().nonnegative().optional(),
});
export type GroundedFact = z.infer<typeof GroundedFactSchema>;

export const GenerationMetadataSchema = z.object({
  modelId: z.string(),
  provider: z.enum(["googleai", "vertexai"]),
  providerRoute: z.literal("vertex-global-adc").optional(),
  promptVersion: z.string(),
  skipped: z.boolean().optional(),
  groundedFacts: GroundedFactSchema.array().optional(),
});
export type GenerationMetadata = z.infer<typeof GenerationMetadataSchema>;

export const StoryGenerationSchema = z.object({
  overview: GenerationMetadataSchema,
  sectionBreaks: GenerationMetadataSchema,
  lyricTranslations: GenerationMetadataSchema,
  sectionNotes: GenerationMetadataSchema,
  wordNotes: GenerationMetadataSchema,
}).partial();
export type StoryGeneration = z.infer<typeof StoryGenerationSchema>;

const InsightScoreValueSchema = z.number().int().min(0).max(100);
export const InsightScoresSchema = z.object({
  trivia: InsightScoreValueSchema,
  depth: InsightScoreValueSchema,
  impact: InsightScoreValueSchema,
});
export type InsightScores = z.infer<typeof InsightScoresSchema>;

export const InsightScoreCacheSchema = z.object({
  scores: InsightScoresSchema,
  generation: GenerationMetadataSchema.pick({
    modelId: true,
    provider: true,
    providerRoute: true,
    promptVersion: true,
  }),
});
const ScopedInsightScoresSchema = z.object({
  koLyricsOnly: InsightScoreCacheSchema.optional(),
  enLyricsOnly: InsightScoreCacheSchema.optional(),
  koWithSources: InsightScoreCacheSchema.optional(),
  enWithSources: InsightScoreCacheSchema.optional(),
});

// ==============================
// track 관련 스키마
// ==============================

// `tracks/{trackId}` 문서 스키마
export const TrackSummarySchema = z.object({
  title: z.string(),
  artists: z.string().array(),
  album: z.string().nullable(),
  albumArt: z.string(),
  durationInSeconds: z.number(),
  publishedAt: z.string().nullable(),
  createdAt: z.string(),
  stats: z.object({
    favoriteCount: z.number(),
    viewCount: z.number(),
  }),
  storyCount: z.number(),
  lyricsTiming: z.literal("plain").optional(),

  scores: z
    .object({
      trivia: z.number(),
      depth: z.number(),
      impact: z.number(),
    })
    .optional(),
});
export type TrackSummary = z.infer<typeof TrackSummarySchema>;

export const TrackSchema = TrackSummarySchema.extend({
  lyrics: z.record(LyricsProviderSchema, LyricSchema.array().optional()),
  insightGeneration: GenerationMetadataSchema.optional(),
  insightScores: ScopedInsightScoresSchema.optional(),
});
export type Track = Omit<z.infer<typeof TrackSchema>, "lyrics"> & {
  lyrics: Partial<Record<LyricsProvider, z.infer<typeof LyricSchema>[]>>;
};

// ==============================
// story 관련 스키마
// ==============================

// 공통 필드
export const BaseStoryFieldsSchema = z.object({
  userId: z.string(),
  userName: z.string(),
  userAvatar: z.string().nullable(),

  language: LanguageSchema,
  lyricsProvider: LyricsProviderSchema,

  updatedAt: z.string(),
  stats: z.object({
    favoriteCount: z.number(),
    viewCount: z.number(),
  }),
});
export type BaseStoryFields = z.infer<typeof BaseStoryFieldsSchema>;

// track 정보 필드
export const TrackInfoFieldsSchema = z.object({
  trackId: z.string(),
  trackTitle: z.string(),
  trackArtists: z.string().array(),
  trackAlbum: z.string().nullable(),
  trackAlbumArt: z.string(),
});
export type TrackInfoFields = z.infer<typeof TrackInfoFieldsSchema>;

// AI 생성 필드
export const GeneratedStoryFieldsSchema = z.object({
  overview: z.string(),
  sectionBreaks: z.number().array(),
  lyricTranslations: z.string().nullable().array(),
  sectionNotes: z.string().nullable().array(),
  wordNotes: WordNoteSchema.array(),
  generation: StoryGenerationSchema.optional(),
  sectionNotesStatus: z.enum(["READY", "FAILED"]).optional(),
  sectionNotesErrorCode: errorCode.optional(),
  sectionNotesAttempt: z.string().uuid().optional(),
});
export type GeneratedStoryFields = z.infer<typeof GeneratedStoryFieldsSchema>;

// `stories/{storyId}` 문서 스키마
export const StorySchema = BaseStoryFieldsSchema.merge(TrackInfoFieldsSchema).merge(
  GeneratedStoryFieldsSchema.partial()
).extend({
  // Connect a completed generation to a report opened while it was streaming.
  previewVersion: z.string().optional(),
});
export type Story = z.infer<typeof StorySchema>;

// `stories/{storyId}/favorites/{userId}` 문서 스키마
export const FavoriteSchema = z.object({
  createdAt: z.string(),
});
export type Favorite = z.infer<typeof FavoriteSchema>;

// `stories/{storyId}/reactions` 공통 필드
export const BaseReactionFieldsSchema = z.object({
  userId: z.string(),
  createdAt: z.string(),
  timestampInSeconds: z.number(),
});

// `stories/{storyId}/reactions` 문서 스키마
export const ReactionSchema = z.union([
  BaseReactionFieldsSchema.extend({
    type: z.literal("emoji"),
    content: ReactionEmojiSchema,
  }),

  BaseReactionFieldsSchema.extend({
    type: z.literal("comment"),
    content: z.string(),
  }),
]);
export type Reaction = z.infer<typeof ReactionSchema>;

// `stories/{storyId}/buckets/{bucketId}` 문서 스키마
export const BucketSchema = z.object({
  start: z.number(),
  end: z.number(),
  counts: z.record(z.union([ReactionEmojiSchema, z.literal("comment")]), z.number()),
});
export type Bucket = z.infer<typeof BucketSchema>;

// ==============================
// retrieveTrackCache 관련 스키마
// ==============================

export const RetrieveTrackCacheSchema = z.object({
  trackId: z.string(),
  title: z.string(),
  artist: z.string(),
  durationInSeconds: z.number(),
  createdAt: z.string(),
});
export type RetrieveTrackCache = z.infer<typeof RetrieveTrackCacheSchema>;

// Firestore SDKs expose different Timestamp classes. The stored shape is shared.
const StoredTimestampSchema = z.object({
  seconds: z.number().int(),
  nanoseconds: z.number().int().min(0).max(999_999_999),
});
export const StoredFavoriteSchema = FavoriteSchema.extend({
  userId: z.string(),
  createdAt: StoredTimestampSchema,
});
export const StoredReactionSchema = z.union([
  BaseReactionFieldsSchema.extend({
    createdAt: StoredTimestampSchema,
    type: z.literal("emoji"),
    content: ReactionEmojiSchema,
  }),
  BaseReactionFieldsSchema.extend({
    createdAt: StoredTimestampSchema,
    type: z.literal("comment"),
    content: z.string(),
  }),
]);
export const StoredRetrieveTrackCacheSchema = RetrieveTrackCacheSchema.extend({
  createdAt: StoredTimestampSchema,
});
export type StoredRetrieveTrackCache = z.infer<typeof StoredRetrieveTrackCacheSchema>;
