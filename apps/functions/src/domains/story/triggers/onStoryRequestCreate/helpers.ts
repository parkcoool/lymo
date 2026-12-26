import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

import { GeneratedStoryFieldsSchema, Story, Track } from "@lymo/schemas/doc";
import { ERROR_CODES, ErrorCode } from "@lymo/schemas/error";
import { Language, LyricsProvider } from "@lymo/schemas/shared";
import admin from "firebase-admin";
import { DocumentReference, FieldValue } from "firebase-admin/firestore";
import { logger } from "firebase-functions";

import { aiModels } from "@/config/aiModels";
import { generateLyricsTranslationsFlow, generateWordNotesFlow } from "@/domains/lyric";
import { generateSectionBreaksFlow } from "@/domains/story/flows/generateSectionBreaks";
import { generateSectionNotesFlow } from "@/domains/story/flows/generateSectionNotes";
import { generateTrackOverviewFlow } from "@/domains/track/flows/generateTrackOverview";
import KnownError from "@/shared/errors/KnownError";
import { documentKey } from "@/shared/http/callable";
import { trackSummary } from "@/shared/tools/trackSummary";
import { validSectionBreaks } from "@/shared/utils/indexedValues";

import {
  checkpointFromStory,
  generateStory,
  getStoryLyrics,
  previewFields,
  StoryCheckpoint,
} from "../../flows/generateStory/flow";
import { getStoryDoc } from "../../tools/getStoryDoc";

import { ActiveRequest, FinishedStory, publishPreview, REQUEST_RETENTION_MS, storyFields } from "./utils";

const CHECKPOINT_LIFETIME_MS = 24 * 60 * 60 * 1000;
const GENERATION_VERSION = 5;

interface StoryJob {
  owner: string | null;
  leaseUntil: number;
  inputKey: string;
  checkpoint: StoryCheckpoint;
  reviewVersion?: string;
  sectionNotesErrorCode?: ErrorCode;
  revision: number;
  expiresAt: Date;
}

interface EnsureDefaultStoryInput {
  track: Track;
  trackId: string;
  language: Language;
  request: ActiveRequest;
  deadline: number;
  sectionNotesAttempt?: string;
}

function timestampAfter(ms: number) {
  return new Date(Date.now() + ms);
}

function finishedStory(storyId: string, attempt?: string): FinishedStory {
  return { storyId, ...(attempt ? { sectionNotesAttempt: attempt } : {}) };
}

export function completeCachedStory(story: Story, track: Track, lyricsProvider: LyricsProvider) {
  const parsed = GeneratedStoryFieldsSchema.safeParse(story);
  const lines = track.lyrics[lyricsProvider]?.length ?? 0;
  if (story.lyricsProvider !== lyricsProvider || !parsed.success || lines === 0 || !parsed.data.overview.trim()) return false;

  const { sectionBreaks, sectionNotes, lyricTranslations, sectionNotesStatus } = parsed.data;
  const strictlyOrdered = sectionBreaks.length === 0 || validSectionBreaks(sectionBreaks, lines);
  const notesComplete = sectionNotesStatus === "FAILED" ||
    sectionNotes.length === sectionBreaks.length + 1 ||
    (sectionBreaks.length === 0 && sectionNotes.length === 0);
  return lyricTranslations.length === lines && strictlyOrdered && notesComplete;
}

function matchesFailedNotes(story: Story | undefined, expectedAttempt: string | undefined) {
  return expectedAttempt !== undefined &&
    story?.sectionNotesStatus === "FAILED" &&
    story.sectionNotesAttempt === expectedAttempt;
}

export async function ensureDefaultStory({
  track,
  trackId,
  language,
  request,
  deadline,
  sectionNotesAttempt,
}: EnsureDefaultStoryInput) {
  const providers: LyricsProvider[] = ["lrclib", "none"];
  const availableProvider = providers.find((provider) => track.lyrics[provider]?.length);
  if (!availableProvider) throw new KnownError(ERROR_CODES.LYRICS_PROVIDER_NOT_FOUND);
  const lyricsProvider = availableProvider;

  const db = admin.firestore();
  const key = documentKey(trackId, language, "bot");
  const canonicalStoryRef = db.collection("stories").doc(key) as DocumentReference<Story>;
  const jobRef = db.collection("storyGenerationJobs").doc(key) as DocumentReference<StoryJob>;
  const receiptRef = db.collection("storyCompletionReceipts").doc(request.attempt);
  const base = storyFields(track, trackId, language, lyricsProvider);
  const receipt = (story: FinishedStory) => ({ ...story, expiresAt: timestampAfter(REQUEST_RETENTION_MS) });

  async function findStory() {
    const canonical = (await canonicalStoryRef.get()).data();
    return canonical
      ? { id: canonicalStoryRef.id, data: canonical }
      : getStoryDoc({ trackId, userId: "bot", language });
  }

  async function rememberCommittedStory(existing: { id: string; data: Story }) {
    const result = finishedStory(existing.id, existing.data.sectionNotesAttempt);
    await receiptRef.set(receipt(result));
    return result;
  }

  function canReturnExisting(existing: Awaited<ReturnType<typeof findStory>>) {
    return existing && completeCachedStory(existing.data, track, lyricsProvider) &&
      !matchesFailedNotes(existing.data, sectionNotesAttempt);
  }

  let existing = await findStory();
  if (existing && canReturnExisting(existing)) return rememberCommittedStory(existing);

  if (sectionNotesAttempt && (!existing || !completeCachedStory(existing.data, track, lyricsProvider))) {
    throw new KnownError(ERROR_CODES.STORY_NOT_FOUND);
  }

  const lyrics = getStoryLyrics(track, lyricsProvider);
  const inputKey = documentKey(GENERATION_VERSION, JSON.stringify([
    track.title, track.artists, track.album, lyricsProvider, lyrics, aiModels, sectionNotesAttempt ?? null,
  ]));
  const checkpoint = sectionNotesAttempt && existing ? checkpointFromStory(existing.data) : {};
  const previousGeneration = sectionNotesAttempt && existing ? existing.data.generation ?? {} : undefined;
  let storyRef = existing ? db.collection("stories").doc(existing.id) as DocumentReference<Story> : canonicalStoryRef;

  async function showProgress(job: StoryJob) {
    await publishPreview(
      request,
      storyRef.id,
      base,
      previewFields(job.checkpoint, job.sectionNotesErrorCode, previousGeneration),
      job.revision,
      job.reviewVersion ?? documentKey("legacy", job.inputKey),
      lyrics.length
    );
  }

  let waitMs = 700;
  let claimedJob: StoryJob | undefined;
  while (deadline - Date.now() > 10_000) {
    const lease = await db.runTransaction(async (tx) => {
      const job = (await tx.get(jobRef)).data();
      const now = Date.now();
      if (job?.owner && job.leaseUntil > now) {
        return { claimed: false, progress: job.inputKey === inputKey ? job : undefined };
      }
      const resumable = job?.inputKey === inputKey ? job : undefined;
      const next: StoryJob = {
        owner: request.worker,
        leaseUntil: deadline + 30_000,
        inputKey,
        checkpoint: resumable?.checkpoint ?? checkpoint,
        reviewVersion: resumable ? resumable.reviewVersion ?? documentKey("legacy", resumable.inputKey) : randomUUID(),
        revision: (job?.revision ?? 0) + 1,
        expiresAt: timestampAfter(CHECKPOINT_LIFETIME_MS),
      };
      tx.set(jobRef, next);
      return { claimed: true, progress: next };
    });
    if (lease.claimed) {
      claimedJob = lease.progress;
      break;
    }
    if (lease.progress) {
      try {
        await showProgress(lease.progress);
      } catch (error) {
        logger.warn("Story follower preview write failed", { type: error instanceof Error ? error.name : "unknown" });
      }
    }

    await delay(waitMs);
    waitMs = Math.min(waitMs * 2, 4_000);
    existing = await findStory();
    if (existing && canReturnExisting(existing)) return rememberCommittedStory(existing);
  }
  if (!claimedJob) throw new KnownError(ERROR_CODES.AI_GENERATION_FAILED);

  let stage: "generate" | "save" = "generate";
  try {
    existing = await findStory();
    if (existing && canReturnExisting(existing)) return await rememberCommittedStory(existing);
    if (sectionNotesAttempt && !matchesFailedNotes(existing?.data, sectionNotesAttempt)) {
      throw new KnownError(ERROR_CODES.STORY_NOT_FOUND);
    }

    storyRef = existing ? db.collection("stories").doc(existing.id) as DocumentReference<Story> : canonicalStoryRef;
    await showProgress(claimedJob);

    async function saveProgress(fields: StoryCheckpoint, errorCode?: ErrorCode) {
      const progress = await db.runTransaction(async (tx) => {
        const job = (await tx.get(jobRef)).data();
        if (job?.owner !== request.worker || job.leaseUntil <= Date.now()) {
          throw new Error("Story generation lease expired");
        }

        const next: StoryJob = {
          ...job,
          checkpoint: { ...job.checkpoint, ...fields },
          revision: job.revision + 1,
          ...(errorCode ? { sectionNotesErrorCode: errorCode } : {}),
        };
        tx.set(jobRef, next);
        return next;
      });

      try {
        await showProgress(progress);
      } catch (error) {
        logger.warn("Story preview write failed", { type: error instanceof Error ? error.name : "unknown" });
      }
    }

    const generated = await generateStory({
      track,
      lyricsProvider,
      language,
      checkpoint: claimedJob.checkpoint,
      signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
      saveField: (field, value) => saveProgress({ [field]: value }),
      onSectionNotesFailed: () => saveProgress({}, ERROR_CODES.AI_GENERATION_FAILED),
    }, {
      generateSectionBreaks: generateSectionBreaksFlow,
      generateSectionNotes: generateSectionNotesFlow,
      generateTranslations: generateLyricsTranslationsFlow,
      generateOverview: generateTrackOverviewFlow,
      generateWordNotes: generateWordNotesFlow,
    });

    stage = "save";
    const data = GeneratedStoryFieldsSchema.parse(generated);
    if (
      data.lyricTranslations.length !== lyrics.length ||
      data.sectionNotes.length !== data.sectionBreaks.length + 1 ||
      (!sectionNotesAttempt && !validSectionBreaks(data.sectionBreaks, lyrics.length)) ||
      !data.overview.trim()
    ) throw new KnownError(ERROR_CODES.AI_GENERATION_FAILED);

    const trackRef = db.collection("tracks").doc(trackId) as DocumentReference<Track>;
    return await db.runTransaction(async (tx) => {
      const job = (await tx.get(jobRef)).data();
      if (job?.owner !== request.worker || job.leaseUntil <= Date.now()) {
        throw new Error("Story generation lease expired");
      }
      const previewVersion = job.reviewVersion ?? documentKey("legacy", job.inputKey);
      const currentStory = (await tx.get(storyRef)).data();
      let result = finishedStory(storyRef.id, request.attempt);
      if (sectionNotesAttempt) {
        if (!currentStory) throw new KnownError(ERROR_CODES.STORY_NOT_FOUND);
        if (matchesFailedNotes(currentStory, sectionNotesAttempt)) {
          const generation = { ...currentStory.generation };
          if (data.generation?.sectionNotes) generation.sectionNotes = data.generation.sectionNotes;
          else delete generation.sectionNotes;
          tx.update(storyRef, {
            previewVersion,
            sectionNotes: data.sectionNotes,
            sectionNotesStatus: data.sectionNotesStatus,
            sectionNotesErrorCode: data.sectionNotesErrorCode ?? FieldValue.delete(),
            sectionNotesAttempt: request.attempt,
            generation,
            updatedAt: new Date().toISOString(),
          });
        } else {
          result = finishedStory(storyRef.id, currentStory.sectionNotesAttempt);
        }
      } else if (currentStory) {
        tx.update(storyRef, {
          ...data,
          previewVersion,
          lyricsProvider,
          sectionNotesErrorCode: data.sectionNotesErrorCode ?? FieldValue.delete(),
          sectionNotesAttempt: request.attempt,
          updatedAt: new Date().toISOString(),
        });
      } else {
        const currentTrack = (await tx.get(trackRef)).data();
        if (!currentTrack) throw new KnownError(ERROR_CODES.TRACK_NOT_FOUND);
        tx.create(storyRef, { ...base, ...data, previewVersion, sectionNotesAttempt: request.attempt });
        const storyCount = (currentTrack.storyCount ?? 0) + 1;
        tx.update(trackRef, { storyCount });
        tx.set(db.collection("trackSummaries").doc(trackId), trackSummary({ ...currentTrack, storyCount }));
      }

      tx.set(receiptRef, receipt(result));
      tx.delete(jobRef);
      return result;
    });
  } catch (error) {
    if (error instanceof KnownError) throw error;
    logger.error("Story generation job failed", { stage, type: error instanceof Error ? error.name : "unknown" });
    throw new KnownError(stage === "save" ? ERROR_CODES.STORY_SAVE_FAILED : ERROR_CODES.AI_GENERATION_FAILED);
  } finally {
    try {
      await db.runTransaction(async (tx) => {
        const job = (await tx.get(jobRef)).data();
        if (job?.owner === request.worker) tx.update(jobRef, { owner: null, leaseUntil: 0 });
      });
    } catch (error) {
      logger.warn("Story generation lease release failed", { type: error instanceof Error ? error.name : "unknown" });
    }
  }
}
