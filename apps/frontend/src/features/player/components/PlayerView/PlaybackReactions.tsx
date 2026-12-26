import * as Crypto from "expo-crypto";

import useCreateEmojiReactionMutation from "@/entities/reaction/hooks/useCreateEmojiReactionMutation";
import useEmojiQueue from "@/entities/reaction/hooks/useEmojiQueue";
import useReactionBucket from "@/entities/reaction/hooks/useReactionBucket";
import Emojis from "@/entities/reaction/ui";

import ReactionTrigger from "../ReactionTrigger";

interface PlaybackReactionsProps {
  storyId: string;
  hidden: boolean;
  bucketIndex?: number;
  getReactionTime: () => number | undefined;
}

export default function PlaybackReactions({ storyId, bucketIndex, getReactionTime, hidden }: PlaybackReactionsProps) {
  const { items, addBucket } = useEmojiQueue();
  useReactionBucket(storyId, bucketIndex, addBucket);

  const { mutate, isPending } = useCreateEmojiReactionMutation((result) => {
    addBucket(result.bucketId, result.bucket.counts);
  });

  if (hidden) return null;
  return (
    <>
      <Emojis items={items} />
      {bucketIndex !== undefined && (
        <ReactionTrigger
          bucketIndex={bucketIndex}
          isPending={isPending}
          onReact={(emoji) => {
            const seconds = getReactionTime();
            if (seconds === undefined) return;
            mutate({
              storyId,
              timestampInSeconds: seconds,
              type: "emoji",
              content: emoji,
              operationId: Crypto.randomUUID(),
            });
          }}
        />
      )}
    </>
  );
}
