import { RetrieveTrackInput } from "@lymo/schemas/functions";
import { useQuery } from "@tanstack/react-query";

import { retryTransient } from "@/core/callableRecovery";
import retrieveTrack from "@/entities/track/api/retrieveTrack";
import KnownError from "@/shared/errors/KnownError";
import usePlayerQueriesEnabled from "@/shared/hooks/usePlayerQueriesEnabled";
import { runWhenForeground } from "@/shared/utils/appForeground";

/**
 * retrieveTrack를 호출하는 쿼리 훅입니다.
 * @returns 쿼리 결과
 */
export default function useRetrieveTrack(params: RetrieveTrackInput) {
  const enabled = usePlayerQueriesEnabled();
  return useQuery({
    queryKey: ["retrieve-track", params],
    queryFn: ({ signal }) =>
      runWhenForeground(signal, async () => {
        const { data } = await retrieveTrack(params, signal);
        if (data.success) return data.data;
        throw new KnownError(data.error, data.message);
      }),
    enabled,
    retry: retryTransient,
    staleTime: 5 * 60 * 1000,
  });
}
