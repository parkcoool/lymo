import { ERROR_CODES } from "@lymo/schemas/error";

import KnownError from "@/shared/errors/KnownError";

// Split one optional stage's deadline across at most two serial calls.
// Only our own soft timeout qualifies. A cancellation, bad response or
// explicit provider error is never a reason to double the request.
export async function retryOnTimeout<T>(
  run: (signal: AbortSignal) => Promise<T>, signal: AbortSignal, budgetMs: number
): Promise<T> {
  signal.throwIfAborted();
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(budgetMs)]);
  const first = AbortSignal.timeout(Math.floor(budgetMs / 2));
  try {
    return await run(AbortSignal.any([deadline, first]));
  } catch (error) {
    if (!first.aborted || deadline.aborted) throw error;
    return run(deadline);
  }
}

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
