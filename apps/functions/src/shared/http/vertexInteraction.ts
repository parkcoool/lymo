import admin from "firebase-admin";
import { z } from "zod";

import { readJsonResponse } from "./readJsonResponse";

const responseSchema = z.object({
  status: z.literal("completed"),
  steps: z.array(z.object({
    type: z.string(),
    content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
  })),
});

export function interactionText(data: unknown) {
  const parsed = responseSchema.safeParse(data);
  if (!parsed.success) return;
  return parsed.data.steps.filter(step => step.type === "model_output")
    .flatMap(step => step.content ?? []).filter(part => part.type === "text")
    .map(part => part.text).join("").trim();
}

export class InteractionResponseError extends Error {
  constructor(readonly status: number) {
    super("Model service unavailable");
  }
}

export async function requestInteraction(body: object, signal: AbortSignal) {
  const project = process.env.GCLOUD_PROJECT ?? process.env.GOOGLE_CLOUD_PROJECT;
  if (!project || project.startsWith("demo-") || process.env.FUNCTIONS_EMULATOR === "true") return;
  const credential = admin.app().options.credential;
  if (!credential) return;
  const token = await credential.getAccessToken();
  signal.throwIfAborted();
  // One direct Interactions request. No SDK initialization, retries, search or storage.
  const response = await fetch(`https://aiplatform.googleapis.com/v1beta1/projects/${project}/locations/global/interactions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "authorization": `Bearer ${token.access_token}`,
      "x-goog-user-project": project,
      // Match the step-based response contract of the pinned Vertex adapter.
      "Api-Revision": "2026-05-20",
    },
    redirect: "error",
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new InteractionResponseError(response.status);
  }
  return readJsonResponse(response, 65_536);
}
