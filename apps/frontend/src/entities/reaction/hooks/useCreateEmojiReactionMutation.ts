import type { CreateReactionInput, CreateReactionOutput } from "@lymo/schemas/functions";
import { httpsCallable } from "@react-native-firebase/functions";
import { useMutation } from "@tanstack/react-query";
import { Alert } from "react-native";

import functions from "@/core/functions";

const createReaction = httpsCallable<CreateReactionInput, CreateReactionOutput>(
  functions,
  "createReaction"
);

export default function useCreateEmojiReactionMutation(onAccepted: (result: CreateReactionOutput) => void) {
  return useMutation({
    mutationFn: async (input: CreateReactionInput) => (await createReaction(input)).data,
    retry: 1,
    onSuccess: onAccepted,
    onError: () => Alert.alert("이모지 반응을 보내지 못했어요.", "잠시 후 다시 시도해주세요."),
  });
}
