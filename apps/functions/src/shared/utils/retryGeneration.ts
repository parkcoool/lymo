import { ERROR_CODES } from "@lymo/schemas/error";

import KnownError from "@/shared/errors/KnownError";

interface GenerationRetryOptions {
  signal: AbortSignal;
  attemptTimeoutMs?: number;
  attempts?: number;
  onFailure?: (error: unknown, attempt: number) => void;
}

export async function retryGeneration<T>(
  generate: (signal: AbortSignal, attempt: number) => Promise<T | null>,
  { signal, attemptTimeoutMs = 45_000, attempts = 3, onFailure }: GenerationRetryOptions
) {
  for (let attempt = 0; attempt < attempts && !signal.aborted; attempt++) {
    const attemptSignal = AbortSignal.any([signal, AbortSignal.timeout(attemptTimeoutMs)]);
    try {
      const result = await generate(attemptSignal, attempt);
      if (!attemptSignal.aborted && result !== null) return result;
    } catch (error) {
      onFailure?.(error, attempt);
    }
  }

  throw new KnownError(ERROR_CODES.AI_GENERATION_FAILED);
}
