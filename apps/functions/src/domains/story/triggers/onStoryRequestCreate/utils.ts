import { Story, Track } from "@lymo/schemas/doc";
import { ErrorCode } from "@lymo/schemas/error";
import { StoryProgressFields } from "@lymo/schemas/rtdb";
import { Language, LyricsProvider } from "@lymo/schemas/shared";
import admin from "firebase-admin";
import { Reference } from "firebase-admin/database";

import { noteIndex } from "../../tools/noteIndex";

export const STORY_WORKER_TIMEOUT_SECONDS = 300;
export const STALE_REQUEST_MS = 330_000;
export const REQUEST_RETENTION_MS = 24 * 60 * 60 * 1000;

// Only allow numeric durations and an enumerated result into the operational
// counters. "updatedAt" also advances with the opening and every checkpoint.
export function storyResult(
  record: { queuedAt?: number; startedAt?: number; retrySectionNotes?: boolean },
  code: ErrorCode | "finished", recovered: boolean, endedAt: number
) {
  const { queuedAt, startedAt } = record;
  const duration = (from?: number, to?: number) =>
    from !== undefined && to !== undefined && Number.isFinite(from) && Number.isFinite(to)
      ? Math.max(0, to - from) : null;
  return {
    code, recovered, notesRetry: record.retrySectionNotes === true,
    elapsedMs: duration(startedAt, endedAt), queuedMs: duration(queuedAt, startedAt),
    totalMs: duration(queuedAt, endedAt),
  };
}

export interface ActiveRequest {
  ref: Reference;
  attempt: string;
  worker: string;
}

export function storyRequestRef(requestId: string) {
  return admin.database().ref(`storyRequestsV2/${requestId}`);
}

export function isRequestStale(data: { updatedAt?: unknown; startedAt?: unknown }, now: number) {
  const updatedAt = typeof data.updatedAt === "string" ? Date.parse(data.updatedAt) : 0;
  const startedAt = typeof data.startedAt === "number" ? data.startedAt : updatedAt;
  return !Number.isFinite(startedAt) || now - startedAt >= STALE_REQUEST_MS;
}

export async function claimPendingRequest({ ref, attempt, worker }: ActiveRequest, startedAt: number) {
  const claim = await ref.transaction((record) => {
    // An uncached transaction receives null first. Return null to retry against the server.
    if (record === null) return null;
    if (record.attempt !== attempt || record.status !== "PENDING" || record.worker) return;
    return {
      ...record, worker, startedAt, activeUntil: startedAt + STALE_REQUEST_MS,
      status: record.overview && record.storyId ? "IN_PROGRESS" : "PENDING",
    };
  }, undefined, false);
  if (!claim.committed || !claim.snapshot.exists()) return;
  // Validate the original pending input, even when the claim simultaneously
  // made the opening visible to older clients.
  return { ...claim.snapshot.val(), status: "PENDING" };
}

export async function updateActiveRequest(
  { ref, attempt, worker }: ActiveRequest,
  update: (record: Record<string, unknown>, timestamp: string) => object | undefined
) {
  const timestamp = new Date().toISOString();
  const updateResult = await ref.transaction((record) => {
    if (record === null) return null;
    if (
      record?.attempt !== attempt ||
      record?.worker !== worker ||
      (record?.status !== "PENDING" && record?.status !== "IN_PROGRESS")
    ) return;
    return update(record, timestamp);
  }, undefined, false);
  return updateResult.committed && updateResult.snapshot.exists();
}

export function storyFields(track: Track, trackId: string, language: Language, lyricsProvider: LyricsProvider) {
  return {
    trackId,
    trackTitle: track.title,
    trackArtists: track.artists,
    trackAlbum: track.album,
    trackAlbumArt: track.albumArt,
    userId: "bot",
    userName: "__BOT__",
    userAvatar: null,
    language,
    lyricsProvider,
    updatedAt: new Date().toISOString(),
    stats: { favoriteCount: 0, viewCount: 0 },
  } satisfies Story;
}

export interface FinishedStory {
  storyId: string;
  sectionNotesAttempt?: string;
}

// One character per lyric. Keep proof of which lines had a translation,
// word or section note, without duplicating any of the text in a receipt.
function previewLines(progress: StoryProgressFields, lineCount: number) {
  const words = new Set(progress.wordNotes?.map(note => note.lyricIndex));
  const sections = progress.sectionNotesFull ?? progress.sectionNotes;
  const breaks = progress.sectionBreaks ?? [];
  return Array.from({ length: lineCount }, (_, line) => {
    const note = sections?.[noteIndex(breaks, line, lineCount)];
    return progress.lyricTranslations?.[line] || words.has(line) || (note && note !== "null") ? "1" : "0";
  }).join("");
}

export async function publishPreview(
  request: ActiveRequest,
  storyId: string,
  base: ReturnType<typeof storyFields>,
  progress: StoryProgressFields,
  revision: number,
  previewVersion: string,
  lineCount: number
) {
  const lineMask = previewLines(progress, lineCount);
  const visible = progress.overviewFull || progress.overview || lineMask.includes("1");
  await updateActiveRequest(request, (record, updatedAt) => {
    if (record.status === "IN_PROGRESS" &&
      typeof record.progressRevision === "number" && record.progressRevision >= revision) return;

    return {
      ...record,
      ...base,
      ...(visible && { review: { ...(record.review as object | undefined), storyId, trackId: base.trackId,
        language: base.language, previewVersion, lineMask } }),
      ...progress,
      sectionNotesErrorCode: progress.sectionNotesErrorCode ?? null,
      updatedAt,
      storyId,
      status: "IN_PROGRESS",
      progressRevision: revision,
    };
  });
}

export async function publishFinished(request: ActiveRequest, story: FinishedStory) {
  return updateActiveRequest(request, ({ ownerUid, review }, updatedAt) => ({
    ownerUid,
    ...(review && typeof review === "object" ? { review } : {}),
    updatedAt,
    status: "FINISHED",
    ...story,
  }));
}

export async function publishFailed(request: ActiveRequest, errorCode: ErrorCode) {
  return updateActiveRequest(request, ({ ownerUid, review }, updatedAt) => ({
    ownerUid,
    ...(review && typeof review === "object" ? { review } : {}),
    updatedAt,
    status: "FAILED",
    errorCode,
  }));
}
