import { setTimeout as delay } from "node:timers/promises";

import {
  GeneratedStoryFieldsSchema,
  Story,
  Track,
} from "@lymo/schemas/doc";
import { ERROR_CODES } from "@lymo/schemas/error";
import { Language, LyricsProvider } from "@lymo/schemas/shared";
import admin from "firebase-admin";
import { DocumentReference } from "firebase-admin/firestore";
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

import { generateStory, getStoryLyrics, previewFields, StoryCheckpoint } from "../../flows/generateStory/flow";
import { getStoryDoc } from "../../tools/getStoryDoc";

import {
  ActiveRequest,
  initializePreview,
  REQUEST_RETENTION_MS,
  storyFields,
  updateActiveRequest,
} from "./utils";

const CHECKPOINT_LIFETIME_MS = 24 * 60 * 60 * 1000;
const GENERATION_VERSION = 3;

interface StoryJob {
  owner: string | null;
  leaseUntil: number;
  inputKey: string;
  checkpoint: StoryCheckpoint;
  expiresAt: Date;
}

interface EnsureDefaultStoryInput {
  track: Track;
  trackId: string;
  language: Language;
  request: ActiveRequest;
  deadline: number;
}

function timestampAfter(ms: number) {
  return new Date(Date.now() + ms);
}

export function completeCachedStory(
  story: Story | undefined,
  track: Track,
  lyricsProvider: LyricsProvider
) {
  const parsed = GeneratedStoryFieldsSchema.safeParse(story);
  const lines = track.lyrics[lyricsProvider]?.length ?? 0;
  if (!story || story.lyricsProvider !== lyricsProvider || !parsed.success || lines === 0 || !parsed.data.overview.trim()) return false;

  const { sectionBreaks, sectionNotes, lyricTranslations } = parsed.data;
  const strictlyOrdered = sectionBreaks.length === 0 || validSectionBreaks(sectionBreaks, lines);
  const notesComplete = sectionNotes.length === sectionBreaks.length + 1
    || (sectionBreaks.length === 0 && sectionNotes.length === 0);
  return lyricTranslations.length === lines && strictlyOrdered && notesComplete;
}

export async function ensureDefaultStory({
  track,
  trackId,
  language,
  request,
  deadline,
}: EnsureDefaultStoryInput) {
  const providers: LyricsProvider[] = ["lrclib", "none"];
  const lyricsProvider = providers.find((provider) => track.lyrics[provider]?.length);
  if (!lyricsProvider) throw new KnownError(ERROR_CODES.LYRICS_PROVIDER_NOT_FOUND);

  const db = admin.firestore();
  const key = documentKey(trackId, language, "bot");
  const canonicalStoryRef = db.collection("stories").doc(key) as DocumentReference<Story>;
  const jobRef = db.collection("storyGenerationJobs").doc(key) as DocumentReference<StoryJob>;
  const receiptRef = db.collection("storyCompletionReceipts").doc(request.attempt);
  const base = storyFields(track, trackId, language, lyricsProvider);
  const receipt = (storyId: string) => ({ storyId, expiresAt: timestampAfter(REQUEST_RETENTION_MS) });

  async function rememberCommittedStory(storyId: string) {
    await receiptRef.set(receipt(storyId));
    return storyId;
  }

  async function findStory() {
    const canonical = (await canonicalStoryRef.get()).data();
    return canonical
      ? { id: canonicalStoryRef.id, data: canonical }
      : getStoryDoc({ trackId, userId: "bot", language });
  }

  let existing = await findStory();
  if (existing && completeCachedStory(existing.data, track, lyricsProvider)) {
    return rememberCommittedStory(existing.id);
  }

  const lyrics = getStoryLyrics(track, lyricsProvider);
  const inputKey = documentKey(GENERATION_VERSION, JSON.stringify([
    track.title, track.artists, track.album, lyricsProvider, lyrics, aiModels,
  ]));

  // Waiting requests use backoff while another user owns the same track and language job.
  let waitMs = 1_000;
  let checkpoint: StoryCheckpoint | null = null;
  while (deadline - Date.now() > 10_000) {
    checkpoint = await db.runTransaction(async (tx) => {
      const job = (await tx.get(jobRef)).data();
      const now = Date.now();
      if (job?.owner && job.leaseUntil > now) return null;

      const fields = job?.inputKey === inputKey ? job.checkpoint : {};
      tx.set(jobRef, {
        owner: request.worker,
        leaseUntil: deadline + 30_000,
        inputKey,
        checkpoint: fields,
        expiresAt: timestampAfter(CHECKPOINT_LIFETIME_MS),
      });
      return fields;
    });
    if (checkpoint !== null) break;

    await delay(waitMs);
    waitMs = Math.min(waitMs * 2, 5_000);
    existing = await findStory();
    if (existing && completeCachedStory(existing.data, track, lyricsProvider)) {
      return rememberCommittedStory(existing.id);
    }
  }
  if (checkpoint === null) throw new KnownError(ERROR_CODES.AI_GENERATION_FAILED);

  let stage: "generate" | "save" = "generate";
  try {
    // A previous execution may have committed while this request was waiting on the lease.
    existing = await findStory();
    if (existing && completeCachedStory(existing.data, track, lyricsProvider)) {
      return await rememberCommittedStory(existing.id);
    }

    const storyRef = existing ? db.collection("stories").doc(existing.id) as DocumentReference<Story> : canonicalStoryRef;
    await initializePreview(request, storyRef.id, base, previewFields(checkpoint));

    const generated = await generateStory({
      track,
      lyricsProvider,
      language,
      checkpoint,
      signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
      async saveField(key, value) {
        await db.runTransaction(async (tx) => {
          const job = (await tx.get(jobRef)).data();
          if (job?.owner !== request.worker || job.leaseUntil <= Date.now()) {
            throw new Error("Story generation lease expired");
          }
          tx.update(jobRef, { [`checkpoint.${key}`]: value });
        });

        // Progress is disposable. Checkpoints remain available if the RTDB write fails.
        try {
          const preview = previewFields({ [key]: value } as StoryCheckpoint);
          await updateActiveRequest(request, (record, updatedAt) => ({ ...record, ...preview, updatedAt }));
        } catch (error) {
          logger.warn("Story preview write failed", { error });
        }
      },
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
      !validSectionBreaks(data.sectionBreaks, lyrics.length) ||
      !data.overview.trim()
    ) throw new KnownError(ERROR_CODES.AI_GENERATION_FAILED);

    const trackRef = db.collection("tracks").doc(trackId) as DocumentReference<Track>;
    await db.runTransaction(async (tx) => {
      const job = (await tx.get(jobRef)).data();
      if (job?.owner !== request.worker || job.leaseUntil <= Date.now()) {
        throw new Error("Story generation lease expired");
      }
      const currentStory = await tx.get(storyRef);
      const currentTrack = (await tx.get(trackRef)).data();
      if (!currentTrack) throw new KnownError(ERROR_CODES.TRACK_NOT_FOUND);

      if (currentStory.exists) {
        tx.update(storyRef, { ...data, lyricsProvider, updatedAt: new Date().toISOString() });
      } else {
        tx.create(storyRef, { ...base, ...data });
        const storyCount = (currentTrack.storyCount ?? 0) + 1;
        tx.update(trackRef, { storyCount });
        tx.set(db.collection("trackSummaries").doc(trackId), trackSummary({ ...currentTrack, storyCount }));
      }

      tx.set(receiptRef, receipt(storyRef.id));
      tx.delete(jobRef);
    });

    return storyRef.id;
  } catch (error) {
    if (error instanceof KnownError) throw error;
    logger.error("Story generation job failed", { stage, error });
    throw new KnownError(stage === "save" ? ERROR_CODES.STORY_SAVE_FAILED : ERROR_CODES.AI_GENERATION_FAILED);
  } finally {
    try {
      await db.runTransaction(async (tx) => {
        const job = (await tx.get(jobRef)).data();
        if (job?.owner === request.worker) tx.update(jobRef, { owner: null, leaseUntil: 0 });
      });
    } catch (error) {
      logger.warn("Story generation lease release failed", { error });
    }
  }
}
