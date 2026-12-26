import { TrackSchema, type Track } from "@lymo/schemas/doc";
import { ERROR_CODES } from "@lymo/schemas/error";
import type { RetrieveTrackInput, TrackSearch } from "@lymo/schemas/functions";
import { logger } from "firebase-functions";

import KnownError from "@/shared/errors/KnownError";
import { createTrackDoc } from "@/shared/tools/createTrackDoc";
import { getTrackDoc } from "@/shared/tools/getTrackDoc";

import { createRetrieveTrackCacheDoc } from "./createRetrieveTrackCacheDoc";

type Metadata = NonNullable<Awaited<ReturnType<typeof import("./resolveTrack").resolveTrack>>["metadata"]>;

async function withLyrics(input: TrackSearch, metadata: Metadata | null | undefined) {
  if (metadata === null) throw new KnownError(ERROR_CODES.EXTERNAL_TRACK_NOT_FOUND);
  if (metadata === undefined) {
    const { searchDirectTrack } = await import("@/integrations/lrclib/tools/searchLRCLib.js");
    const match = await searchDirectTrack(input);
    if (!match) throw new KnownError(ERROR_CODES.TRACK_LOOKUP_FAILED);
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

export async function getOrCreateTrack(input: RetrieveTrackInput): Promise<{ id: string; data: Track }> {
  const cached = await getTrackDoc(input);
  if (cached) return cached;
  if ("trackId" in input) throw new KnownError(ERROR_CODES.TRACK_NOT_FOUND);

  // Stored tracks need only Firestore. No model registration on the fast path.
  const { resolveTrack } = await import("./resolveTrack.js");
  const { stored, metadata } = await resolveTrack(input);
  if (stored) {
    await createRetrieveTrackCacheDoc({ ...input, trackId: stored.id });
    return stored;
  }

  const { id: trackId, fields, lyrics } = await withLyrics(input, metadata).catch((error: unknown) => {
    if (error instanceof KnownError) throw error;
    logger.warn("Synchronized lyrics lookup unavailable");
    throw new KnownError(ERROR_CODES.TRACK_LOOKUP_FAILED);
  });
  const candidate = TrackSchema.parse({
    ...fields,
    lyrics: { lrclib: lyrics },
    createdAt: new Date().toISOString(),
    stats: { favoriteCount: 0, viewCount: 0 },
    storyCount: 0,
  });
  const saved = await createTrackDoc(trackId, candidate);
  await createRetrieveTrackCacheDoc({ ...input, trackId });
  return { id: trackId, data: TrackSchema.parse(saved) };
}
