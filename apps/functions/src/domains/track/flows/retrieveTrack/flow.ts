import type { RetrieveTrackInput, RetrieveTrackOutput } from "@lymo/schemas/functions";
import { logger } from "firebase-functions";

import KnownError from "@/shared/errors/KnownError";
import { getOrCreateTrack } from "@/shared/tools/getOrCreateTrack";

export async function retrieveTrack(input: RetrieveTrackInput): Promise<RetrieveTrackOutput> {
  try {
    return { success: true, data: await getOrCreateTrack(input) };
  } catch (error) {
    if (error instanceof KnownError) {
      logger.info("Track lookup ended without a match", { code: error.code });
      return { success: false, error: error.code, message: error.message };
    }
    logger.error("Unexpected track lookup error", { type: error instanceof Error ? error.name : "unknown" });
    throw error;
  }
}
