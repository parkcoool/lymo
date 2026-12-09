import { useQuery } from "@tanstack/react-query";

import getNewTracks from "@/entities/home/api/getNewTracks";

/**
 * 신규 등록된 곡을 가져오는 suspenseQuery 훅입니다.
 * @returns suspenseQuery 결과
 */
export default function useNewTracksQuery(enabled: boolean) {
  return useQuery({
    queryKey: ["new-tracks"],
    queryFn: async () => getNewTracks(),
    enabled,
    staleTime: 1000 * 60 * 5,
  });
}
