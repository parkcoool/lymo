import { GeneratedStoryFields, GroundedFact, Track } from "@lymo/schemas/doc";
import { ERROR_CODES } from "@lymo/schemas/error";
import { Language, Lyric, LyricsProvider } from "@lymo/schemas/shared";

import { aiModels } from "@/config/aiModels";
import KnownError from "@/shared/errors/KnownError";

type GenerationOptions = { abortSignal: AbortSignal };
type StoryConfig = { language: Language };
type TrackInfo = { title: string; artists: string[]; album: string | null };
type GroundedStage<T, Preview = T> = { value: T; preview: Preview; groundedFacts: GroundedFact[] };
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
}

export function previewFields(checkpoint: StoryCheckpoint): Partial<GeneratedStoryFields> {
  const { overview, sectionNotes, ...plain } = checkpoint;
  return {
    ...plain,
    ...(overview?.preview ? { overview: overview.preview } : {}),
    ...(sectionNotes?.preview ? { sectionNotes: sectionNotes.preview } : {}),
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
      const sectionNotes = await stage("sectionNotes", () =>
        generators.generateSectionNotes({ trackInfo, lyrics: sectionedLyrics, config }, options)
      );
      return { sectionBreaks, sectionNotes };
    })(),
    stage("lyricTranslations", () => generators.generateTranslations({ lyrics, config }, options)),
    stage("overview", () => generators.generateOverview({ trackInfo, lyrics: lines, config }, options)),
    stage("wordNotes", () => generators.generateWordNotes({ trackInfo, lyrics: lines, config }, options)),
  ] as const);

  const [sections, translations, overview, words] = results;
  if (sections.status === "rejected") throw sections.reason;
  if (translations.status === "rejected") throw translations.reason;
  if (overview.status === "rejected") throw overview.reason;
  if (words.status === "rejected") throw words.reason;

  const { sectionBreaks, sectionNotes } = sections.value;
  return {
    sectionBreaks,
    sectionNotes: sectionNotes.value,
    lyricTranslations: translations.value,
    overview: overview.value.value,
    wordNotes: words.value,
    generation: {
      sectionBreaks: { ...aiModels.sectionBreaks, ...(lyrics.length < 2 ? { skipped: true } : {}) },
      sectionNotes: { ...aiModels.sectionNotes, groundedFacts: sectionNotes.groundedFacts },
      lyricTranslations: aiModels.lyricTranslations,
      overview: { ...aiModels.overview, groundedFacts: overview.value.groundedFacts },
      wordNotes: aiModels.wordNotes,
    },
  };
}
