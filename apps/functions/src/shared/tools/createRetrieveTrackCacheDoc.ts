import admin from "firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import { logger } from "firebase-functions";

import { documentKey } from "@/shared/http/callable";

interface CreateRetrieveTrackCacheInput {
  trackId: string;
  title: string;
  artist: string;
  durationInSeconds: number;
}

export async function createRetrieveTrackCacheDoc(input: CreateRetrieveTrackCacheInput) {
  const key = documentKey(input.title, input.artist, input.durationInSeconds);
  try {
    await admin.firestore().collection("retrieveTrackCaches").doc(key).set({
      ...input,
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch (error) {
    logger.warn("Track already stored but its lookup cache could not be saved", {
      type: error instanceof Error ? error.name : "unknown",
    });
  }
}
