import { StorySchema } from "@lymo/schemas/doc";
import { ERROR_CODES } from "@lymo/schemas/error";
import { doc, getDoc } from "@react-native-firebase/firestore";

import firestore from "@/core/firestore";
import KnownError from "@/shared/errors/KnownError";

export default async function getStoryById(storyId: string) {
  const snapshot = await getDoc(doc(firestore, "stories", storyId));
  if (!snapshot.exists()) throw new KnownError(ERROR_CODES.STORY_NOT_FOUND);
  return { id: storyId, data: StorySchema.parse(snapshot.data()) };
}
