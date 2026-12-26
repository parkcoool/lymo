import type { RecordStoryViewInput, RecordStoryViewOutput } from "@lymo/schemas/functions";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { retryTransient } from "@/core/callableRecovery";
import { userMutation } from "@/core/functions";
import { useUserStore } from "@/entities/auth/model/userStore";
import updateCachedStoryStats from "@/entities/story/utils/updateCachedStoryStats";
import usePlayerQueriesEnabled from "@/shared/hooks/usePlayerQueriesEnabled";

const recordStoryView = userMutation<RecordStoryViewInput, RecordStoryViewOutput>("recordStoryView");

export default function useIncreaseViews(storyId?: string) {
  const active = usePlayerQueriesEnabled();
  const uid = useUserStore().user?.uid;
  const recorded = useRef(new Set<string>());
  const inFlight = useRef(new Set<string>());
  const { mutate } = useMutation({
    mutationFn: recordStoryView,
    retry: retryTransient,
    onSuccess: ({ viewCount }, { uid, input: { storyId } }, _context, { client }) => {
      recorded.current.add(`${uid}:${storyId}`);
      updateCachedStoryStats(client, storyId, { viewCount });
    },
    onSettled: (_data, _error, { uid, input: { storyId } }) => {
      inFlight.current.delete(`${uid}:${storyId}`);
    },
  });

  useEffect(() => {
    if (!active || !storyId || !uid) return;
    const key = `${uid}:${storyId}`;
    if (recorded.current.has(key) || inFlight.current.has(key)) return;
    inFlight.current.add(key);
    mutate({ uid, input: { storyId } });
  }, [active, storyId, uid, mutate]);
}
