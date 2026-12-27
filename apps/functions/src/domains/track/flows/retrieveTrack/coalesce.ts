import { ERROR_CODES } from "@lymo/schemas/error";
import type { RetrieveTrackOutput, TrackSearch } from "@lymo/schemas/functions";
import { logger } from "firebase-functions";

import { documentKey } from "@/shared/http/callable";

type Result = Promise<RetrieveTrackOutput>;
const recent = new Map<string, { result: Result; until: number }>();

// A media player can send the same metadata twice while its artwork loads.
// Share at most one repeat within a process, after authentication. Each new
// lookup still pays the full per-user and global quota, even on a cache hit.
export function recognizeOnce(uid: string, input: TrackSearch, start: () => Result): Result {
  const key = documentKey(uid, input.title, input.artist, input.durationInSeconds);
  const previous = recent.get(key);
  if (previous) {
    recent.delete(key);
    if (previous.until > Date.now()) {
      logger.info("Shared duplicate track lookup");
      return previous.result;
    }
  }

  const result = start();
  // Never evict another user's in-flight lookup or keep unbounded responses.
  if (recent.size >= 64) return result;
  const entry = { result, until: Date.now() + 4_000 };
  recent.set(key, entry);
  const forget = () => {
    if (recent.get(key) === entry) recent.delete(key);
  };
  setTimeout(forget, 4_000).unref();
  void result.then(reply => {
    if (!reply.success && reply.error !== ERROR_CODES.EXTERNAL_TRACK_NOT_FOUND &&
      reply.error !== ERROR_CODES.LYRICS_NOT_FOUND) return forget();
    // Allow the second callback just after the first response. A subsequent
    // deliberate retry or a transient error gets an independent request.
    entry.until = Math.min(entry.until, Date.now() + 600);
  }, forget);
  return result;
}
