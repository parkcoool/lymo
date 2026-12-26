import { logger } from "firebase-functions";

import { aiModels } from "@/config/aiModels";

interface Usage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

// Retain only counters, task and model. Provider errors may contain prompts
// and authentication details and must not be attached to application logs.
export async function measureGeneration<T extends { usage?: Usage }>(
  task: keyof typeof aiModels,
  run: () => Promise<T>,
  modelId: string = aiModels[task].modelId
): Promise<T> {
  const started = Date.now();
  let response: T | undefined;
  try {
    response = await run();
    return response;
  } finally {
    const usage = response?.usage;
    logger.info("Generation call", {
      task, model: modelId, elapsedMs: Date.now() - started, received: !!response,
      inputTokens: usage?.inputTokens ?? null,
      outputTokens: usage?.outputTokens ?? null,
      totalTokens: usage?.totalTokens ?? null,
    });
  }
}
