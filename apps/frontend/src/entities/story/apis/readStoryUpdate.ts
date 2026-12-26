import { BaseStoryFieldsSchema, StoryRequestSchema, type StoryRequest } from "@lymo/schemas/rtdb";
import type { Language } from "@lymo/schemas/shared";

interface RequestedStory {
  ownerUid: string;
  trackId: string;
  language: Language;
}

export default function readStoryUpdate(raw: unknown, expected: RequestedStory): StoryRequest | undefined {
  const parsed = StoryRequestSchema.safeParse(raw);
  if (!parsed.success || parsed.data.ownerUid !== expected.ownerUid) return;
  const update = parsed.data;
  if (update.status !== "PENDING" || !("trackId" in update) || update.retrySectionNotes ||
    update.trackId !== expected.trackId || update.language !== expected.language) return update;

  // The server keeps PENDING until the worker claims the request. Only render
  // a validated sentence locally. Never claim work or mark any stage complete.
  if (!raw || typeof raw !== "object" || !("overview" in raw) ||
    typeof raw.overview !== "string" || !raw.overview.trim()) return update;
  const base = BaseStoryFieldsSchema.safeParse(raw);
  if (!base.success || !base.data.storyId || base.data.userId !== "bot") return update;
  return {
    ...base.data,
    ownerUid: update.ownerUid,
    status: "IN_PROGRESS",
    overview: raw.overview,
    sectionNotesStatus: "IN_PROGRESS",
  };
}
