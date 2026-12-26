import { ERROR_CODES } from "@lymo/schemas/error";
import { Language } from "@lymo/schemas/shared";
import { useQuery } from "@tanstack/react-query";

import { retryTransient } from "@/core/callableRecovery";
import KnownError from "@/shared/errors/KnownError";
import usePlayerQueriesEnabled from "@/shared/hooks/usePlayerQueriesEnabled";
import { runWhenForeground } from "@/shared/utils/appForeground";

import getStoryById from "../apis/getStoryById";
import getStoryByTrackId from "../apis/getStoryByTrackId";

interface UseTrackAndStoryQueryParams {
  trackId?: string;
  storyId?: string;
  language?: Language;
  enabled?: boolean;
}

/**
 * 곡 해석을 가져오는 쿼리 훅입니다.
 * @returns 쿼리 결과
 */
export default function useStoryQuery({
  trackId,
  storyId,
  language,
  enabled = true,
}: UseTrackAndStoryQueryParams) {
  const isPlayerActive = usePlayerQueriesEnabled();
  return useQuery({
    queryKey: storyId ? ["story", trackId, language, storyId] : ["story", trackId, language],
    queryFn: ({ signal }) =>
      runWhenForeground(signal, async () => {
        if (!trackId || !language) return null;
        if (!storyId) return getStoryByTrackId({ trackId, language });
        const story = await getStoryById(storyId);
        if (story.data.trackId !== trackId || story.data.language !== language) {
          throw new KnownError(ERROR_CODES.STORY_NOT_FOUND);
        }
        return story;
      }),
    enabled: enabled && isPlayerActive,
    retry: retryTransient,
    staleTime: (query) =>
      query.state.data && query.state.data.data.sectionNotesStatus !== "FAILED" ? Infinity : 0,
  });
}
