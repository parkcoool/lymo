import { Language } from "@lymo/schemas/shared";
import { useQuery } from "@tanstack/react-query";

import usePlayerQueriesEnabled from "@/shared/hooks/usePlayerQueriesEnabled";
import { runWhenForeground } from "@/shared/utils/appForeground";

import getStoryByTrackId from "../apis/getStoryByTrackId";

interface UseTrackAndStoryQueryParams {
  trackId?: string;
  language?: Language;
  enabled?: boolean;
}

/**
 * 곡 해석을 가져오는 쿼리 훅입니다.
 * @returns 쿼리 결과
 */
export default function useStoryQuery({
  trackId,
  language,
  enabled = true,
}: UseTrackAndStoryQueryParams) {
  const isPlayerActive = usePlayerQueriesEnabled();
  return useQuery({
    queryKey: ["story", trackId, language],
    queryFn: ({ signal }) =>
      runWhenForeground(signal, async () => {
        if (!trackId || !language) return null;
        return getStoryByTrackId({ trackId, language });
      }),
    enabled: enabled && isPlayerActive,
    staleTime: (query) =>
      query.state.data && query.state.data.data.sectionNotesStatus !== "FAILED" ? Infinity : 0,
  });
}
