import { RetrieveTrackInputSchema } from "@lymo/schemas/functions";
import { onCall } from "firebase-functions/https";

import { spotifyClientSecret } from "@/config/secrets";
import { authenticatedInput, enforceAppCheck, takeQuota } from "@/shared/http/callable";

import { recognizeOnce } from "./coalesce";

export const retrieveTrackV2 = onCall(
  { enforceAppCheck, secrets: [spotifyClientSecret] },
  async (request) => {
    const { uid, input } = authenticatedInput(request, RetrieveTrackInputSchema);
    const lookup = async () => {
      if ("title" in input) await takeQuota("retrieveTrack", uid, 40, 60 * 60 * 1000, 1500);
      const { retrieveTrack } = await import("./flow.js");
      return retrieveTrack(input);
    };
    return "title" in input ? recognizeOnce(uid, input, lookup) : lookup();
  }
);
