import { RetrieveTrackNotiInputSchema } from "@lymo/schemas/functions";
import admin from "firebase-admin";
import { onCall } from "firebase-functions/https";

import { spotifyClientSecret } from "@/config/secrets";
import { authenticatedInput, enforceAppCheck, takeQuota } from "@/shared/http/callable";

import { shareInsight } from "./shareInsight";

export const retrieveTrackNotiV2 = onCall(
  { enforceAppCheck, secrets: [spotifyClientSecret] },
  async (request) => {
    const { uid, input } = authenticatedInput(request, RetrieveTrackNotiInputSchema);
    await takeQuota("retrieveTrackNoti", uid, 12, 60 * 60 * 1000, 250);
    return shareInsight(admin.firestore(), uid, input, async () => {
      const { retrieveTrackNoti } = await import("./flow.js");
      return retrieveTrackNoti(input);
    });
  }
);
