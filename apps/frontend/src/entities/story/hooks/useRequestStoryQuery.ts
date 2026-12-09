import type { BaseStoryFields, GeneratedStoryFields } from "@lymo/schemas/doc";
import type { RequestStoryInput, RequestStoryOutput } from "@lymo/schemas/functions";
import { StoryRequestSchema, type StoryRequest } from "@lymo/schemas/rtdb";
import { onValue, ref } from "@react-native-firebase/database";
import { httpsCallable } from "@react-native-firebase/functions";
import { experimental_streamedQuery as streamedQuery, useQuery } from "@tanstack/react-query";

import database from "@/core/database";
import functions from "@/core/functions";
import KnownError from "@/shared/errors/KnownError";
import usePlayerQueriesEnabled from "@/shared/hooks/usePlayerQueriesEnabled";
import { runWhenForeground } from "@/shared/utils/appForeground";
import { createStreamChannel } from "@/shared/utils/createStreamChannel";

import getStoryById from "../apis/getStoryById";

const requestStory = httpsCallable<RequestStoryInput, RequestStoryOutput>(functions, "requestStory");
const REQUEST_TIMEOUT_MS = 6 * 60 * 1000;

type StoryProgress = {
  id: string;
  data: BaseStoryFields & Partial<GeneratedStoryFields>;
  status: "IN_PROGRESS" | "FINISHED";
};

export default function useRequestStoryQuery(params: RequestStoryInput, userId: string) {
  const enabled = usePlayerQueriesEnabled();
  return useQuery({
    queryKey: ["request-story", userId, params],
    enabled,
    queryFn: streamedQuery<StoryProgress, StoryProgress | null>({
      streamFn: async function* ({ signal }) {
        const { data } = await runWhenForeground(signal, () => requestStory(params));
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
              if (!signal.aborted) yield { ...story, status: "FINISHED" };
              return;
            }
            if (update.status === "IN_PROGRESS") {
              yield {
                id: update.storyId,
                status: "IN_PROGRESS",
                data: {
                  ...update,
                  userAvatar: update.userAvatar ?? null,
                  sectionNotes: toNullableArray(update.sectionNotes),
                  lyricTranslations: toNullableArray(update.lyricTranslations),
                },
              };
            }
          }
        } finally {
          clearTimeout(timeout);
          unsubscribe?.();
          signal.removeEventListener("abort", channel.close);
          channel.close();
        }
      },
      reducer: (_previous, next) => next,
      initialValue: null,
    }),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: (query) => (query.state.data?.status === "FINISHED" ? Infinity : 0),
  });
}

function toNullableArray(data?: Record<number, string> | (string | null)[]) {
  if (data === undefined || Array.isArray(data)) return data;

  const maxIndex = Math.max(-1, ...Object.keys(data).map(Number));
  return Array.from({ length: maxIndex + 1 }, (_, index) => data[index] ?? null);
}
