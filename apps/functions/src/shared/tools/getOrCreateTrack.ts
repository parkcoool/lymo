import { Track, TrackSchema } from "@lymo/schemas/doc";
import { ERROR_CODES } from "@lymo/schemas/error";
import { RetrieveTrackInputSchema } from "@lymo/schemas/functions";
import { z } from "genkit";

import { ai } from "@/config";
import { searchSpotify } from "@/integrations/spotify";
import KnownError from "@/shared/errors/KnownError";
import getLyricsFromLRCLIB from "@/shared/helpers/getLyricsFromLRCLIB";
import { createTrackDoc } from "@/shared/tools/createTrackDoc";
import { getTrackDoc } from "@/shared/tools/getTrackDoc";

import { createRetrieveTrackCacheDoc } from "./createRetrieveTrackCacheDoc";

const InputSchema = RetrieveTrackInputSchema;

export const OutputSchema = z.object({
  id: z.string(),
  data: TrackSchema,
});

export const getOrCreateTrack = ai.defineTool(
  {
    name: "getOrCreateTrack",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    description: "Retrieve a track from the database or create it if it doesn't exist",
  },
  async (input) => {
    // 1) title, artist, durationInSeconds를 전달한 경우 트랙 검색
    if ("title" in input && "artist" in input && "durationInSeconds" in input) {
      // 1-1) 캐시 조회
      {
        const track = await getTrackDoc(input);
        if (track) return track;
      }

      // 1-2) 캐시 miss 시 외부 API에서 조회
      const spotifyResult = await searchSpotify(input);
      if (!spotifyResult) throw new KnownError(ERROR_CODES.EXTERNAL_TRACK_NOT_FOUND);
      const trackId = spotifyResult.id;

      const existingTrack = await getTrackDoc({ trackId });
      if (existingTrack) {
        await createRetrieveTrackCacheDoc({ ...input, trackId });
        return existingTrack;
      }

      // 1-3) LRCLIB에서 가사 검색
      const lrclibResult = await getLyricsFromLRCLIB({
        title: spotifyResult.title,
        artists: spotifyResult.artists,
        duration: spotifyResult.durationInSeconds,
      });
      if (!lrclibResult) throw new KnownError(ERROR_CODES.LYRICS_NOT_FOUND);

      // 1-4) 곡 데이터 준비
      const now = new Date().toISOString();
      const track: Track = {
        title: spotifyResult.title,
        artists: spotifyResult.artists,
        album: spotifyResult.album,
        albumArt: spotifyResult.albumArt,
        durationInSeconds: spotifyResult.durationInSeconds,
        publishedAt: spotifyResult.publishedAt,
        lyrics: { lrclib: lrclibResult.lyrics },
        createdAt: now,
        stats: { favoriteCount: 0, viewCount: 0 },
        storyCount: 0,
      };

      const storedTrack = await createTrackDoc(trackId, track);
      await createRetrieveTrackCacheDoc({ ...input, trackId });
      return { id: trackId, data: storedTrack };
    }

    // 2) trackId를 전달한 경우
    else {
      const trackQuery = await getTrackDoc(input);
      if (trackQuery) return trackQuery;

      throw new KnownError(ERROR_CODES.TRACK_NOT_FOUND);
    }
  }
);
