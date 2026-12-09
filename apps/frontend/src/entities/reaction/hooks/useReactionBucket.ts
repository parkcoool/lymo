import { BucketSchema, type Bucket } from "@lymo/schemas/doc";
import { doc, onSnapshot } from "@react-native-firebase/firestore";
import { useEffect } from "react";

import firestore from "@/core/firestore";

export default function useReactionBucket(
  storyId: string,
  bucketIndex: number | undefined,
  onUpdate: (bucketId: string, counts: Bucket["counts"]) => void
) {
  useEffect(() => {
    if (bucketIndex === undefined) return;
    const bucketId = String(bucketIndex);
    const source = doc(firestore, "stories", storyId, "buckets", bucketId);
    let active = true;

    const unsubscribe = onSnapshot(
      source,
      (snapshot) => {
        if (!active) return;
        const result = BucketSchema.safeParse(snapshot.data());
        onUpdate(bucketId, result.success ? result.data.counts : {});
      },
      () => {}
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [storyId, bucketIndex, onUpdate]);
}
