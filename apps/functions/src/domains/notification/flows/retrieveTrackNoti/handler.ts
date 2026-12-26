import { RetrieveTrackNotiInputSchema } from "@lymo/schemas/functions";
import { onCall } from "firebase-functions/https";

import { spotifyClientSecret } from "@/config/secrets";
import { authenticatedInput, enforceAppCheck, takeQuota } from "@/shared/http/callable";

export const retrieveTrackNotiV2 = onCall(
  { enforceAppCheck, secrets: [spotifyClientSecret] },
  async (request) => {
    const { uid, input } = authenticatedInput(request, RetrieveTrackNotiInputSchema);
    await takeQuota("retrieveTrackNoti", uid, 12, 60 * 60 * 1000, 250);
    const { retrieveTrackNoti } = await import("./flow.js");
    return retrieveTrackNoti(input);
  }
);
