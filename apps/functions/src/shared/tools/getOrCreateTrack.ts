import { TrackSchema, type Track } from "@lymo/schemas/doc";
import { ERROR_CODES } from "@lymo/schemas/error";
import type { RetrieveTrackInput } from "@lymo/schemas/functions";

import KnownError from "@/shared/errors/KnownError";
import { createTrackDoc } from "@/shared/tools/createTrackDoc";
import { getTrackDoc } from "@/shared/tools/getTrackDoc";

import { createRetrieveTrackCacheDoc } from "./createRetrieveTrackCacheDoc";

export async function getOrCreateTrack(input: RetrieveTrackInput): Promise<{ id: string; data: Track }> {
  const cached = await getTrackDoc(input);
  if (cached) return cached;
  if ("trackId" in input) throw new KnownError(ERROR_CODES.TRACK_NOT_FOUND);

  // Provider tools register with Genkit. Stored tracks need only Firestore.
  const { searchSpotify } = await import("@/integrations/spotify/index.js");
  const metadata = await searchSpotify(input);
  if (!metadata) throw new KnownError(ERROR_CODES.EXTERNAL_TRACK_NOT_FOUND);

  const { id: trackId, ...fields } = metadata;
  const existing = await getTrackDoc({ trackId });
  if (existing) {
    await createRetrieveTrackCacheDoc({ ...input, trackId });
    return existing;
  }

  const { getLyricsFromLRCLIB } = await import("@/shared/helpers/getLyricsFromLRCLIB.js");
  const result = await getLyricsFromLRCLIB({
    title: fields.title,
    artists: fields.artists,
    duration: fields.durationInSeconds,
  });
  if (!result) throw new KnownError(ERROR_CODES.LYRICS_NOT_FOUND);

  const candidate = TrackSchema.parse({
    ...fields,
    lyrics: { lrclib: result.lyrics },
    createdAt: new Date().toISOString(),
    stats: { favoriteCount: 0, viewCount: 0 },
    storyCount: 0,
  });
  const stored = await createTrackDoc(trackId, candidate);
  await createRetrieveTrackCacheDoc({ ...input, trackId });
  return { id: trackId, data: TrackSchema.parse(stored) };
}
