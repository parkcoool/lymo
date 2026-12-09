import { RetrieveTrackInputSchema } from "@lymo/schemas/functions";
import { onCall } from "firebase-functions/https";

import { spotifyClientSecret } from "@/config/secrets";
import { authenticatedInput, enforceAppCheck, takeQuota } from "@/shared/http/callable";

import { retrieveTrack as retrieveTrackFlow } from "./flow";

export const retrieveTrackV2 = onCall(
  { enforceAppCheck, secrets: [spotifyClientSecret] },
  async (request) => {
    const { uid, input } = authenticatedInput(request, RetrieveTrackInputSchema);
    if ("title" in input) await takeQuota("retrieveTrack", uid, 40, 60 * 60 * 1000, 1500);
    return retrieveTrackFlow(input);
  }
);
