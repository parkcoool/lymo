import { TrackSchema, type Track } from "@lymo/schemas/doc";
import { ERROR_CODES } from "@lymo/schemas/error";
import type { RetrieveTrackInput, TrackSearch } from "@lymo/schemas/functions";
import { logger } from "firebase-functions";

import KnownError from "@/shared/errors/KnownError";
import { createTrackDoc } from "@/shared/tools/createTrackDoc";
import { getTrackDoc } from "@/shared/tools/getTrackDoc";

import { cacheRecording, createRetrieveTrackCacheDoc } from "./createRetrieveTrackCacheDoc";
import { preservesMatch, providerSearch } from "./recordingIndex";

type Metadata = NonNullable<Awaited<ReturnType<typeof import("./resolveTrack").resolveTrack>>["metadata"]>;

async function withLyrics(input: TrackSearch, metadata: Metadata | null | undefined) {
  if (!metadata) {
    const { searchDirectTrack } = await import("@/integrations/lrclib/tools/searchLRCLib.js");
    const match = await searchDirectTrack(input);
    if (!match) throw new KnownError(metadata === null
      ? ERROR_CODES.EXTERNAL_TRACK_NOT_FOUND : ERROR_CODES.TRACK_LOOKUP_FAILED);
    logger.info("Matched recording using synchronized lyrics");
    return match;
  }

  const { id, ...fields } = metadata;
  const { getLyricsFromLRCLIB } = await import("@/shared/helpers/getLyricsFromLRCLIB.js");
  const result = await getLyricsFromLRCLIB({
    title: fields.title,
    artists: fields.artists,
    duration: fields.durationInSeconds,
  });
  if (!result) throw new KnownError(ERROR_CODES.LYRICS_NOT_FOUND);
  return { id, fields, lyrics: result.lyrics };
}

interface Lookup {
  source?: "cache" | "store" | "existing" | "provider" | "fallback";
  cacheMs?: number;
  catalogMs?: number;
  lyricsMs?: number;
}

export async function getOrCreateTrack(input: RetrieveTrackInput): Promise<{ id: string; data: Track }> {
  const start = Date.now();
  const timings: Lookup = {};
  let code = "unexpected";
  try {
    const match = await locate(input, timings);
    code = "matched";
    return match;
  } catch (error) {
    if (error instanceof KnownError) code = error.code;
    throw error;
  } finally {
    logger.info("Track lookup", {
      ...timings, mode: "trackId" in input ? "id" : "metadata", code, elapsedMs: Date.now() - start,
    });
  }
}

async function locate(input: RetrieveTrackInput, timings: Lookup) {
  const cache = Date.now();
  const cached = await getTrackDoc(input).finally(() => { timings.cacheMs = Date.now() - cache; });
  if (cached) {
    timings.source = "trackId" in input ? "store" : "cache";
    return cached;
  }
  if ("trackId" in input) throw new KnownError(ERROR_CODES.TRACK_NOT_FOUND);

  // Stored tracks need only Firestore. No model registration on the fast path.
  const { resolveTrack, findRecording } = await import("./resolveTrack.js");
  const catalog = Date.now();
  const { stored, metadata } = await resolveTrack(input).finally(() => { timings.catalogMs = Date.now() - catalog; });
  if (stored) {
    timings.source = "existing";
    await cacheRecording(input, stored, Boolean(metadata));
    return stored;
  }

  const lookup = Date.now();
  timings.source = metadata ? "provider" : "fallback";
  const { id: trackId, fields, lyrics } = await withLyrics(input, metadata).catch((error: unknown) => {
    if (error instanceof KnownError) throw error;
    logger.warn("Synchronized lyrics lookup unavailable");
    throw new KnownError(ERROR_CODES.TRACK_LOOKUP_FAILED);
  }).finally(() => { timings.lyricsMs = Date.now() - lookup; });
  // Players frequently uppercase titles or collapse whitespace. Query the original
  // provider spelling too, so a fallback does not split existing likes and stories.
  const verified = providerSearch(fields);
  if (!metadata && (input.title !== verified.title || input.artist !== verified.artist ||
    input.durationInSeconds !== verified.durationInSeconds)) {
    const original = await findRecording(verified);
    if (original && preservesMatch(verified, input.durationInSeconds, original.data)) {
      await createRetrieveTrackCacheDoc({ ...input, trackId: original.id }, original.data);
      return original;
    }
  }
  const candidate = TrackSchema.parse({
    ...fields,
    lyrics: { lrclib: lyrics },
    createdAt: new Date().toISOString(),
    stats: { favoriteCount: 0, viewCount: 0 },
    storyCount: 0,
  });
  const saved = await createTrackDoc(trackId, candidate, metadata ? undefined : input.durationInSeconds);
  if (metadata) await cacheRecording(input, saved, true);
  else await createRetrieveTrackCacheDoc({ ...input, trackId: saved.id }, saved.data);
  return saved;
}
