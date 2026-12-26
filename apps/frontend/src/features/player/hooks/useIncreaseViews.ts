import type { RecordStoryViewInput, RecordStoryViewOutput } from "@lymo/schemas/functions";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { retryTransient } from "@/core/callableRecovery";
import { callable } from "@/core/functions";
import updateCachedStoryStats from "@/entities/story/utils/updateCachedStoryStats";

const recordStoryView = callable<RecordStoryViewInput, RecordStoryViewOutput>("recordStoryView");

export default function useIncreaseViews(storyId?: string) {
  const recorded = useRef(new Set<string>());
  const inFlight = useRef(new Set<string>());
  const { mutate } = useMutation({
    mutationFn: async (id: string) => (await recordStoryView({ storyId: id })).data,
    retry: retryTransient,
    onSuccess: ({ viewCount }, id, _context, { client }) => {
      recorded.current.add(id);
      updateCachedStoryStats(client, id, { viewCount });
    },
    onSettled: (_data, _error, id) => {
      inFlight.current.delete(id);
    },
  });

  useEffect(() => {
    if (!storyId || recorded.current.has(storyId) || inFlight.current.has(storyId)) return;
    inFlight.current.add(storyId);
    mutate(storyId);
  }, [storyId, mutate]);
}
