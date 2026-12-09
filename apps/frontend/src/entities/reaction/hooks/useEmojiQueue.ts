import * as Crypto from "expo-crypto";
import { useEffect, useMemo, useState } from "react";

import createEmojiQueue, { type EmojiItem } from "../utils/createEmojiQueue";

export default function useEmojiQueue() {
  const [items, setItems] = useState<EmojiItem[]>([]);
  const controller = useMemo(() => createEmojiQueue(setItems, Crypto.randomUUID), []);

  useEffect(() => {
    controller.start();
    return controller.stop;
  }, [controller]);

  return { items, addBucket: controller.addBucket };
}
