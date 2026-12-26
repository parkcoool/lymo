import type { BaseStoryFields, GeneratedStoryFields } from "@lymo/schemas/doc";
import type { ReportStoryInput } from "@lymo/schemas/functions";
import type { StoryProgressFields, StoryReadyFields, StoryRequest } from "@lymo/schemas/rtdb";

export type SectionNotesStatus = NonNullable<StoryProgressFields["sectionNotesStatus"]>;

export type PlayableStoryFields = BaseStoryFields &
  Partial<Omit<GeneratedStoryFields, "sectionNotesStatus">> &
  Pick<StoryProgressFields, "sectionNotesStatus"> & {
    review?: { requestId: string; previewVersion?: string; openingVersion?: string; lineMask?: string };
  };

export interface PlayableStory {
  id: string;
  data: PlayableStoryFields;
}
export interface StoryProgress extends PlayableStory {
  status: "IN_PROGRESS" | "FINISHED";
  readyFields?: StoryReadyFields;
}

export function normalizeIndexedStrings(
  data?: Record<number, string> | (string | null)[],
  ready = false,
  length?: number
): (string | null)[] | undefined {
  if (data === undefined && !ready) return undefined;
  const size = length ?? (Array.isArray(data)
    ? data.length
    : Math.max(-1, ...Object.keys(data ?? {}).map(Number)) + 1);
  return Array.from({ length: size }, (_, index) => data?.[index] ?? null);
}

export function getStoryPreview(
  update: Extract<StoryRequest, { status: "IN_PROGRESS" }>,
  lyricCount?: number,
  requestId?: string
): StoryProgress {
  const ready = update.readyFields;
  return {
    id: update.storyId,
    status: "IN_PROGRESS",
    readyFields: ready,
    data: {
      ...update,
      review: requestId && update.review ? { ...update.review, requestId } : undefined,
      userAvatar: update.userAvatar ?? null,
      overview: update.overviewFull ?? update.overview,
      sectionNotes: normalizeIndexedStrings(
        update.sectionNotesFull ?? update.sectionNotes,
        ready?.sectionNotes,
        ready?.sectionBreaks ? (update.sectionBreaks?.length ?? 0) + 1 : undefined
      ),
      lyricTranslations: normalizeIndexedStrings(
        update.lyricTranslations,
        ready?.lyricTranslations,
        lyricCount
      ),
    },
  };
}

function mergeFields(previous: PlayableStoryFields, next: PlayableStoryFields): PlayableStoryFields {
  return {
    ...previous,
    ...next,
    overview: next.overview ?? previous.overview,
    lyricTranslations: next.lyricTranslations ?? previous.lyricTranslations,
    sectionBreaks: next.sectionBreaks ?? previous.sectionBreaks,
    sectionNotes: next.sectionNotes ?? previous.sectionNotes,
    wordNotes: next.wordNotes ?? previous.wordNotes,
    generation: previous.generation || next.generation
      ? { ...previous.generation, ...next.generation }
      : undefined,
  };
}

export function mergeStoryProgress(previous: StoryProgress | null, next: StoryProgress): StoryProgress {
  if (!previous || previous.id !== next.id || next.status === "FINISHED") return next;
  // A retry may replace the whole draft while keeping the same story ID.
  if (previous.data.review?.previewVersion &&
    previous.data.review.previewVersion !== next.data.review?.previewVersion) return next;
  return {
    ...next,
    data: mergeFields(previous.data, next.data),
    readyFields: { ...previous.readyFields, ...next.readyFields },
  };
}

// Choose the output the reader actually saw. In particular, a section
// retry can publish fresh notes over a previously saved interpretation.
export function reportVersion(story: PlayableStoryFields, stored: boolean, opening: boolean, line?: number):
  Pick<ReportStoryInput, "stage" | "version" | "requestId"> | undefined {
  const review = story.review;
  if (opening && line === undefined && !stored) {
    if (!review?.openingVersion) return;
    return { stage: "opening", version: review.openingVersion, requestId: review.requestId };
  }
  if (review?.previewVersion) {
    if (line !== undefined && review.lineMask?.[line] !== "1") return;
    return { stage: "preview", version: review.previewVersion, requestId: review.requestId };
  }
  if (stored) return { stage: "saved", version: story.updatedAt };
}

export function getStoryPresentation(
  saved: PlayableStory | null,
  progress: StoryProgress | null | undefined,
  fetching: boolean
) {
  const stored = saved ?? (progress?.status === "FINISHED" ? progress : undefined);
  const preview = progress?.status === "IN_PROGRESS" ? progress : undefined;
  const matchingPreview = preview && (!stored || (fetching && stored.id === preview.id))
    ? preview
    : undefined;
  const story = stored && matchingPreview
    ? {
        ...stored,
        data: {
          ...stored.data,
          review: matchingPreview.readyFields?.sectionNotes ? matchingPreview.data.review : undefined,
          sectionBreaks: matchingPreview.data.sectionBreaks ?? stored.data.sectionBreaks,
          sectionNotes: matchingPreview.data.sectionNotes ?? stored.data.sectionNotes,
          sectionNotesStatus: matchingPreview.data.sectionNotesStatus ?? stored.data.sectionNotesStatus,
          generation: {
            ...stored.data.generation,
            sectionNotes: matchingPreview.data.generation?.sectionNotes ?? stored.data.generation?.sectionNotes,
          },
        },
      }
    : stored ?? matchingPreview;
  const overviewReady = !!stored || matchingPreview?.readyFields?.overview === true || !!story?.data.overview;
  const translationsReady =
    !!stored ||
    matchingPreview?.readyFields?.lyricTranslations === true ||
    story?.data.lyricTranslations !== undefined;
  const sectionNotesStatus: SectionNotesStatus = matchingPreview?.readyFields?.sectionNotes
    ? "READY"
    : fetching && stored?.data.sectionNotesStatus === "FAILED"
      ? "IN_PROGRESS"
      : story?.data.sectionNotesStatus ?? (stored || story?.data.sectionNotes !== undefined
        ? "READY"
        : "IN_PROGRESS");

  return {
    story,
    isStored: !!stored,
    openingVisible: !stored && !matchingPreview?.readyFields?.overview && !!matchingPreview?.data.overview?.trim(),
    overviewReady,
    translationsReady,
    sectionNotesStatus,
    hasReadableResult: !!story && (
      !!story.data.overview ||
      !!story.data.generation?.overview?.groundedFacts?.length ||
      translationsReady ||
      !!story.data.sectionNotes?.length
    ),
  };
}
