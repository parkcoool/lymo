import { GeneratedStoryFields, GroundedFact, Story, StoryGeneration, Track } from "@lymo/schemas/doc";
import { ERROR_CODES, ErrorCode } from "@lymo/schemas/error";
import { StoryProgressFields, StoryReadyFields } from "@lymo/schemas/rtdb";
import { Language, Lyric, LyricsProvider } from "@lymo/schemas/shared";

import { aiModels } from "@/config/aiModels";
import KnownError from "@/shared/errors/KnownError";

type GenerationOptions = { abortSignal: AbortSignal };
type StoryConfig = { language: Language };
type TrackInfo = { title: string; artists: string[]; album: string | null };
type GroundedStage<T, Preview = T> = { value: T; preview: Preview; groundedFacts: GroundedFact[]; modelId?: string };
type StoryStages = Pick<GeneratedStoryFields, "sectionBreaks" | "lyricTranslations" | "wordNotes"> & {
  overview: GroundedStage<string, string | null>;
  sectionNotes: GroundedStage<(string | null)[]>;
};
export type StoryCheckpoint = Partial<StoryStages>;

interface StoryGenerators {
  generateSectionBreaks: (input: { lyrics: Lyric[] }, options: GenerationOptions) => Promise<number[]>;
  generateSectionNotes: (
    input: { trackInfo: TrackInfo; lyrics: string[][]; config: StoryConfig },
    options: GenerationOptions
  ) => Promise<StoryStages["sectionNotes"]>;
  generateTranslations: (
    input: { lyrics: Lyric[]; config: StoryConfig },
    options: GenerationOptions
  ) => Promise<StoryStages["lyricTranslations"]>;
  generateOverview: (
    input: { trackInfo: TrackInfo; lyrics: string[]; config: StoryConfig },
    options: GenerationOptions
  ) => Promise<StoryStages["overview"]>;
  generateWordNotes: (
    input: { trackInfo: TrackInfo; lyrics: string[]; config: StoryConfig },
    options: GenerationOptions
  ) => Promise<StoryStages["wordNotes"]>;
}

interface GenerateStoryInput {
  track: Track;
  lyricsProvider: LyricsProvider;
  language: Language;
  checkpoint: StoryCheckpoint;
  signal: AbortSignal;
  saveField: <K extends keyof StoryStages>(key: K, value: StoryStages[K]) => Promise<void>;
  onSectionNotesFailed?: () => Promise<void>;
}

export function checkpointFromStory(story: Story): StoryCheckpoint {
  return {
    ...(story.overview !== undefined ? {
      overview: {
        value: story.overview,
        preview: null,
        groundedFacts: story.generation?.overview?.groundedFacts ?? [],
      },
    } : {}),
    ...(story.sectionBreaks !== undefined ? { sectionBreaks: story.sectionBreaks } : {}),
    ...(story.lyricTranslations !== undefined ? { lyricTranslations: story.lyricTranslations } : {}),
    ...(story.wordNotes !== undefined ? { wordNotes: story.wordNotes } : {}),
  };
}

function stageMetadata(base: NonNullable<StoryGeneration["overview"]>, stage: GroundedStage<unknown>) {
  return { ...base, modelId: stage.modelId ?? base.modelId, groundedFacts: stage.groundedFacts };
}

export function previewFields(
  checkpoint: StoryCheckpoint,
  sectionNotesErrorCode?: ErrorCode,
  previousGeneration?: StoryGeneration
): StoryProgressFields {
  const { overview, sectionNotes, ...plain } = checkpoint;
  const configured = previousGeneration ?? aiModels;
  const readyFields: StoryReadyFields = {};
  const generation: StoryGeneration = {};
  if (overview) {
    readyFields.overview = true;
    if (configured.overview) generation.overview = stageMetadata(configured.overview, overview);
  }
  if (plain.lyricTranslations) {
    readyFields.lyricTranslations = true;
    if (configured.lyricTranslations) generation.lyricTranslations = configured.lyricTranslations;
  }
  if (plain.sectionBreaks) {
    readyFields.sectionBreaks = true;
    if (configured.sectionBreaks) generation.sectionBreaks = configured.sectionBreaks;
  }
  if (plain.wordNotes) {
    readyFields.wordNotes = true;
    if (configured.wordNotes) generation.wordNotes = configured.wordNotes;
  }
  if (sectionNotes) {
    readyFields.sectionNotes = true;
    generation.sectionNotes = stageMetadata(aiModels.sectionNotes, sectionNotes);
  }

  return {
    ...plain,
    readyFields,
    generation,
    ...(overview?.preview ? { overview: overview.preview } : {}),
    ...(overview && overview.value !== overview.preview ? { overviewFull: overview.value } : {}),
    ...(sectionNotes ? {
      sectionNotes: sectionNotes.preview,
      ...(sectionNotes.groundedFacts.length ? { sectionNotesFull: sectionNotes.value } : {}),
    } : {}),
    sectionNotesStatus: sectionNotes ? "READY" : sectionNotesErrorCode ? "FAILED" : "IN_PROGRESS",
    ...(sectionNotesErrorCode ? { sectionNotesErrorCode } : {}),
  };
}

export function getStoryLyrics(track: Track, lyricsProvider: LyricsProvider): Lyric[] {
  const lyrics = track.lyrics[lyricsProvider];
  if (!lyrics?.length) throw new KnownError(ERROR_CODES.LYRICS_NOT_FOUND);

  if (lyrics.length > 300 || lyrics.reduce((total, line) => total + line.text.length, 0) > 18_000) {
    throw new KnownError(ERROR_CODES.LYRICS_TOO_LONG);
  }
  return lyrics;
}

export async function generateStory({
  track,
  lyricsProvider,
  language,
  checkpoint,
  signal,
  saveField,
  onSectionNotesFailed,
}: GenerateStoryInput, generators: StoryGenerators): Promise<GeneratedStoryFields> {
  const lyrics = getStoryLyrics(track, lyricsProvider);
  const trackInfo = {
    title: track.title.slice(0, 200),
    artists: track.artists.slice(0, 8).map((name) => name.slice(0, 200)),
    album: track.album?.slice(0, 200) ?? null,
  };
  const config = { language };
  const options = { abortSignal: signal };
  const lines = lyrics.map((line) => line.text);

  async function stage<K extends keyof StoryStages>(
    key: K,
    generate: () => Promise<StoryStages[K]>
  ) {
    signal.throwIfAborted();
    const cached = checkpoint[key];
    if (cached !== undefined) return cached;

    const value = await generate();
    signal.throwIfAborted();
    await saveField(key, value);
    return value;
  }

  async function optionalWords() {
    signal.throwIfAborted();
    if (checkpoint.wordNotes) return { notes: checkpoint.wordNotes, skipped: false };
    let notes: StoryStages["wordNotes"];
    try {
      notes = await generators.generateWordNotes({ trackInfo, lyrics: lines, config }, options);
    } catch (error) {
      // Do not lose a finished translation because an optional glossary
      // failed. Never checkpoint a failure or swallow storage errors.
      if (signal.aborted) throw error;
      return { notes: [], skipped: true };
    }
    signal.throwIfAborted();
    await saveField("wordNotes", notes);
    return { notes, skipped: false };
  }

  const results = await Promise.allSettled([
    (async () => {
      const sectionBreaks = await stage("sectionBreaks", () =>
        generators.generateSectionBreaks({ lyrics }, options)
      );
      let start = 0;
      const sectionedLyrics = [...sectionBreaks, lyrics.length - 1].map((end) => {
        const section = lines.slice(start, end + 1);
        start = end + 1;
        return section;
      });
      try {
        const sectionNotes = await stage("sectionNotes", async () => {
          const result = await generators.generateSectionNotes(
            { trackInfo, lyrics: sectionedLyrics, config }, options
          );
          if (result.value.length !== sectionedLyrics.length) {
            throw new KnownError(ERROR_CODES.AI_GENERATION_FAILED);
          }
          return result;
        });
        return { sectionBreaks, sectionNotes };
      } catch {
        await onSectionNotesFailed?.();
        return { sectionBreaks, sectionNotes: null };
      }
    })(),
    stage("lyricTranslations", () => generators.generateTranslations({ lyrics, config }, options)),
    stage("overview", () => generators.generateOverview({ trackInfo, lyrics: lines, config }, options)),
    optionalWords(),
  ] as const);

  const [sections, translations, overview, words] = results;
  if (sections.status === "rejected") throw sections.reason;
  if (translations.status === "rejected") throw translations.reason;
  if (overview.status === "rejected") throw overview.reason;
  if (words.status === "rejected") throw words.reason;

  const { sectionBreaks, sectionNotes } = sections.value;
  return {
    sectionBreaks,
    sectionNotes: sectionNotes?.value ?? Array<string | null>(sectionBreaks.length + 1).fill(null),
    sectionNotesStatus: sectionNotes ? "READY" : "FAILED",
    ...(sectionNotes ? {} : { sectionNotesErrorCode: ERROR_CODES.AI_GENERATION_FAILED }),
    lyricTranslations: translations.value,
    overview: overview.value.value,
    wordNotes: words.value.notes,
    generation: {
      sectionBreaks: { ...aiModels.sectionBreaks, ...(lyrics.length < 2 ? { skipped: true } : {}) },
      ...(sectionNotes ? {
        sectionNotes: stageMetadata(aiModels.sectionNotes, sectionNotes),
      } : {}),
      lyricTranslations: aiModels.lyricTranslations,
      overview: stageMetadata(aiModels.overview, overview.value),
      wordNotes: { ...aiModels.wordNotes, ...(words.value.skipped && { skipped: true }) },
    },
  };
}
