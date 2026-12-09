import { useQuery } from "@tanstack/react-query";

import getPopularTracks from "@/entities/home/api/getPopularTracks";

/**
 * 인기있는 곡을 가져오는 suspenseQuery 훅입니다.
 * @returns suspenseQuery 결과
 */
export default function usePopularTracksQuery(enabled: boolean) {
  return useQuery({
    queryKey: ["popular-tracks"],
    queryFn: async () => getPopularTracks(),
    enabled,
    staleTime: 1000 * 60 * 5,
  });
}
