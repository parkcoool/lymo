import type { Track } from "@lymo/schemas/doc";
import type { RequestStoryInput, RequestStoryOutput } from "@lymo/schemas/functions";
import { StoryRequestSchema, type StoryRequest } from "@lymo/schemas/rtdb";
import type { Language } from "@lymo/schemas/shared";
import { onValue, ref } from "@react-native-firebase/database";
import { httpsCallable } from "@react-native-firebase/functions";
import { experimental_streamedQuery as streamedQuery, useQuery } from "@tanstack/react-query";
import { useRef } from "react";

import database from "@/core/database";
import functions from "@/core/functions";
import KnownError from "@/shared/errors/KnownError";
import usePlayerQueriesEnabled from "@/shared/hooks/usePlayerQueriesEnabled";
import { runWhenForeground } from "@/shared/utils/appForeground";
import { createStreamChannel } from "@/shared/utils/createStreamChannel";

import getStoryById from "../apis/getStoryById";
import { getStoryPreview, mergeStoryProgress, type StoryProgress } from "../utils/storyPresentation";

const requestStory = httpsCallable<RequestStoryInput, RequestStoryOutput>(functions, "requestStory");
const REQUEST_TIMEOUT_MS = 6 * 60 * 1000;

type RetryRequest = { mode: "all" } | { mode: "sectionNotes"; attempt: string };

export default function useRequestStoryQuery(
  track: { id: string; data: Track },
  language: Language,
  userId: string,
  startAutomatically: boolean
) {
  const trackId = track.id;
  const enabled = usePlayerQueriesEnabled() && startAutomatically && !!userId;
  const nextRetry = useRef<RetryRequest | undefined>(undefined);
  const query = useQuery({
    queryKey: ["request-story", userId, trackId, language],
    enabled,
    queryFn: streamedQuery<StoryProgress, StoryProgress | null>({
      refetchMode: "append",
      streamFn: async function* ({ signal, client }) {
        const retryRequest = nextRetry.current;
        nextRetry.current = undefined;
        const input: RequestStoryInput = retryRequest?.mode === "sectionNotes"
          ? { trackId, language, retrySectionNotes: true, sectionNotesAttempt: retryRequest.attempt }
          : { trackId, language, ...(retryRequest?.mode === "all" ? { retry: true } : {}) };
        const { data } = await runWhenForeground(signal, () => requestStory(input));
        if (signal.aborted) return;

        const channel = createStreamChannel<StoryRequest>();
        const requestRef = ref(database, `storyRequestsV2/${data.requestId}`);
        const timeout = setTimeout(() => {
          channel.fail(new Error("해석 생성 응답이 지연되고 있어요."));
        }, REQUEST_TIMEOUT_MS);
        signal.addEventListener("abort", channel.close, { once: true });

        let unsubscribe: (() => void) | undefined;
        try {
          unsubscribe = onValue(
            requestRef,
            (snapshot) => {
              const result = StoryRequestSchema.safeParse(snapshot.val());
              if (!result.success) {
                channel.fail(new Error("해석 요청 상태를 확인할 수 없어요."));
                return;
              }
              channel.push(result.data);
            },
            channel.fail
          );

          for await (const update of channel.iterator()) {
            if (signal.aborted) return;
            if (update.status === "FAILED") throw new KnownError(update.errorCode);
            if (update.status === "FINISHED") {
              const story = await runWhenForeground(signal, () => getStoryById(update.storyId));
              const storyKey = ["story", trackId, language];
              await client.cancelQueries({ queryKey: storyKey, exact: true });
              if (signal.aborted) return;
              client.setQueryData(storyKey, story);
              yield { ...story, status: "FINISHED" };
              return;
            }
            if (update.status === "IN_PROGRESS") {
              yield getStoryPreview(update, track.data.lyrics[update.lyricsProvider]?.length);
            }
          }
        } finally {
          clearTimeout(timeout);
          unsubscribe?.();
          signal.removeEventListener("abort", channel.close);
          channel.close();
        }
      },

      reducer: mergeStoryProgress,
      initialValue: null,
    }),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: (current) => current.state.data?.status === "FINISHED" &&
      current.state.data.data.sectionNotesStatus !== "FAILED" ? Infinity : 0,
  });

  const retry = async (request: RetryRequest) => {
    if (query.isFetching) return;
    nextRetry.current = request;
    try {
      await query.refetch({ cancelRefetch: false });
    } finally {
      nextRetry.current = undefined;
    }
  };

  return { ...query, retry };
}
