import { Language } from "@lymo/schemas/shared";
import {
  collection,
  getDocs,
  limit,
  query,
  where,
} from "@react-native-firebase/firestore";

import firestore from "@/core/firestore";

import { readStory } from "./readPlayerDocument";

interface GetStoryByTrackIdParams {
  trackId: string;
  language: Language;
}

export default async function getStoryByTrackId({ trackId, language }: GetStoryByTrackIdParams) {
  const storyCollectionRef = collection(firestore, "stories");
  const q = query(
    storyCollectionRef,
    where("language", "==", language),
    where("trackId", "==", trackId),
    limit(1)
  );

  const [storyDoc] = (await getDocs(q)).docs;
  if (!storyDoc) return null;
  return { id: storyDoc.id, data: readStory(storyDoc.data()) };
}
