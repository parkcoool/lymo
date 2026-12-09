import { RetrieveTrackNotiInputSchema } from "@lymo/schemas/functions";
import { onCall } from "firebase-functions/https";

import { geminiApiKey, spotifyClientSecret } from "@/config/secrets";
import { authenticatedInput, enforceAppCheck, takeQuota } from "@/shared/http/callable";

import { retrieveTrackNoti as retrieveTrackNotiFlow } from "./flow";

export const retrieveTrackNotiV2 = onCall(
  { enforceAppCheck, secrets: [spotifyClientSecret, geminiApiKey] },
  async (request) => {
    const { uid, input } = authenticatedInput(request, RetrieveTrackNotiInputSchema);
    await takeQuota("retrieveTrackNoti", uid, 12, 60 * 60 * 1000, 250);
    return retrieveTrackNotiFlow(input);
  }
);
