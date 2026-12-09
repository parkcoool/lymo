import * as Crypto from "expo-crypto";

import useCreateEmojiReactionMutation from "@/entities/reaction/hooks/useCreateEmojiReactionMutation";
import useEmojiQueue from "@/entities/reaction/hooks/useEmojiQueue";
import useReactionBucket from "@/entities/reaction/hooks/useReactionBucket";
import Emojis from "@/entities/reaction/ui";

import ReactionTrigger from "../ReactionTrigger";

interface PlaybackReactionsProps {
  storyId: string;
  seconds?: number;
}

export default function PlaybackReactions({ storyId, seconds }: PlaybackReactionsProps) {
  const { items, addBucket } = useEmojiQueue();
  const bucketIndex = seconds === undefined ? undefined : Math.floor(seconds / 5);
  useReactionBucket(storyId, bucketIndex, addBucket);

  const { mutate, isPending } = useCreateEmojiReactionMutation((result) => {
    addBucket(result.bucketId, result.bucket.counts);
  });

  return (
    <>
      <Emojis items={items} />
      {seconds !== undefined && (
        <ReactionTrigger
          isPending={isPending}
          onReact={(emoji) => mutate({
            storyId,
            timestampInSeconds: seconds,
            type: "emoji",
            content: emoji,
            operationId: Crypto.randomUUID(),
          })}
        />
      )}
    </>
  );
}
