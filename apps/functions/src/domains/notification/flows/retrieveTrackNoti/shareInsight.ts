import { randomUUID } from "node:crypto";

import { RetrieveTrackNotiInput, RetrieveTrackNotiOutput, RetrieveTrackNotiOutputSchema } from "@lymo/schemas/functions";
import type { DocumentData, DocumentReference, Firestore } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { HttpsError } from "firebase-functions/https";

import { aiModels } from "@/config/aiModels";
import { documentKey } from "@/shared/http/callable";

type Result = RetrieveTrackNotiOutput;
type Job = { attempt: string; expires: number; result?: Result };
const LEASE_MS = 60_000;
const REPLAY_MS = 10_000;

export function insightRequestKey(uid: string, input: RetrieveTrackNotiInput) {
  // Schema parsing fixes field order. Do not store raw request fields or user IDs.
  return documentKey("insight-v1", uid, JSON.stringify(input), JSON.stringify(aiModels.notification));
}

export function currentJob(data: DocumentData | undefined, now: number): Job | undefined {
  if (typeof data?.attempt !== "string" || !data.attempt ||
    typeof data.expiresAt?.toMillis !== "function") return undefined;
  const expires = data.expiresAt.toMillis();
  if (!Number.isFinite(expires) || expires <= now) return undefined;
  const job = { attempt: data.attempt, expires };
  if (!("result" in data)) return job;
  const parsed = RetrieveTrackNotiOutputSchema.safeParse(data.result);
  if (parsed.success && parsed.data.success) return { ...job, result: parsed.data };
  return undefined;
}

async function waitForResult(ref: DocumentReference, previous: Job, deadline: number): Promise<Result> {
  let stop: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<Result>((resolve, reject) => {
      const retry = () => reject(new HttpsError("aborted", "알림을 다시 요청해주세요."));
      const remaining = Math.min(previous.expires, deadline) - Date.now();
      if (remaining <= 0) return retry();
      timer = setTimeout(retry, remaining);
      stop = ref.onSnapshot(snapshot => {
        const job = currentJob(snapshot.data(), Date.now());
        if (job?.attempt !== previous.attempt) retry();
        else if (job.result) resolve(job.result);
      }, retry);
    });
  } finally {
    clearTimeout(timer);
    stop?.();
  }
}

// Android can restart WorkManager after the first request reached a different instance.
// Each caller must pass its own authentication and quota checks before joining a job.
export async function shareInsight(
  db: Firestore, uid: string, input: RetrieveTrackNotiInput, generate: () => Promise<Result>
): Promise<Result> {
  const ref = db.collection("notificationJobs").doc(insightRequestKey(uid, input));
  const attempt = randomUUID();
  const deadline = Date.now() + 45_000;
  const previous = await db.runTransaction(async tx => {
    const active = currentJob((await tx.get(ref)).data(), Date.now());
    if (!active) tx.set(ref, { attempt, expiresAt: new Date(Date.now() + LEASE_MS) });
    return active;
  });
  // A retried transaction may observe our own committed lease after a lost acknowledgement.
  if (previous && previous.attempt !== attempt) {
    if (previous.result && previous.expires > Date.now()) return previous.result;
    return waitForResult(ref, previous, deadline);
  }

  let result: Result | undefined;
  try {
    result = await generate();
    return result;
  } finally {
    // Never make a provider call inside a Firestore transaction, which can be retried.
    await db.runTransaction(async tx => {
      const current = currentJob((await tx.get(ref)).data(), Date.now());
      if (current?.attempt !== attempt || current.result) return;
      if (result?.success) {
        tx.set(ref, { attempt, result, expiresAt: new Date(Date.now() + REPLAY_MS) });
      } else {
        tx.delete(ref);
      }
    }).catch(() => logger.warn("Could not finalize a notification job"));
  }
}
