import type { CreateReactionInput, CreateReactionOutput } from "@lymo/schemas/functions";
import { useMutation } from "@tanstack/react-query";

import { retryTransient } from "@/core/callableRecovery";
import { userMutation } from "@/core/functions";
import { useUserStore } from "@/entities/auth/model/userStore";
import { showMessage } from "@/shared/components/Prompt";

const createReaction = userMutation<CreateReactionInput, CreateReactionOutput>("createReaction");

export default function useCreateEmojiReactionMutation(onAccepted: (result: CreateReactionOutput) => void) {
  const uid = useUserStore().user?.uid;
  const { mutate, isPending } = useMutation({
    mutationFn: createReaction,
    retry: retryTransient,
    onSuccess: onAccepted,
    onError: () => showMessage("이모지 반응을 보내지 못했어요.", "잠시 후 다시 시도해주세요."),
  });
  return {
    isPending,
    mutate: (input: CreateReactionInput) => {
      if (uid) mutate({ uid, input });
    },
  };
}
