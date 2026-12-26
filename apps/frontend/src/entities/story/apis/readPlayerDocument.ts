import { StorySchema, TrackSchema } from "@lymo/schemas/doc";

export function readStory(raw: unknown) {
  const result = StorySchema.safeParse(raw);
  if (!result.success) throw new Error("저장된 해석을 불러오지 못했어요.");
  return result.data;
}

export function readTrack(raw: unknown) {
  const result = TrackSchema.safeParse(raw);
  if (!result.success) throw new Error("저장된 곡을 불러오지 못했어요.");
  return result.data;
}
