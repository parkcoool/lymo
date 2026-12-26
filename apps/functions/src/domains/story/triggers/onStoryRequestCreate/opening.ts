import { TrackSchema } from "@lymo/schemas/doc";
import type { Language, LyricsProvider } from "@lymo/schemas/shared";
import admin from "firebase-admin";
import type { DataSnapshot, Reference } from "firebase-admin/database";
import { FieldValue } from "firebase-admin/firestore";
import { logger } from "firebase-functions";

import { documentKey } from "@/shared/http/callable";

import { generateOpening, OpeningResponseError } from "../../flows/generateOpening/flow";
import { getStoryLyrics } from "../../flows/generateStory/flow";

import { storyFields } from "./utils";

interface OpeningRequest {
  ref: Reference;
  attempt: string;
  ownerUid: string;
  trackId: string;
  language: Language;
}

// A timeout or crash after reservation must never result in another charge,
// even for a different user. Neither selection nor generation needs a write lock.
async function reserveOpening({ trackId, language }: OpeningRequest, storyId: string, signal: AbortSignal) {
  const db = admin.firestore();
  const marker = db.collection("storyOpeningClaims").doc(storyId);
  const [stored, existing] = await Promise.all([
    db.collection("tracks").doc(trackId).get(),
    db.collection("stories").where("trackId", "==", trackId)
      .where("language", "==", language).limit(1).select().get(),
  ]);
  if (!stored.exists || !existing.empty) return;
  const parsed = TrackSchema.safeParse(stored.data());
  if (!parsed.success) return;
  const provider: LyricsProvider = parsed.data.lyrics.lrclib?.length ? "lrclib" : "none";
  const lyrics = getStoryLyrics(parsed.data, provider);
  if (!lyrics.some(line => line.text.trim())) return;
  signal.throwIfAborted();
  try {
    // create() atomically fails if the marker exists. Reading it first inside a
    // transaction would make simultaneous callers contend on shared read locks.
    await marker.create({ createdAt: FieldValue.serverTimestamp() });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 6) return; // ALREADY_EXISTS
    throw error;
  }
  return { track: parsed.data, lyrics, provider };
}

export async function publishOpening(request: OpeningRequest, fields: ReturnType<typeof storyFields>,
  storyId: string, overview: string, signal: AbortSignal) {
  const result = await request.ref.transaction((record) => {
    if (signal.aborted) return;
    if (record === null) return null;
    if (record.attempt !== request.attempt || record.ownerUid !== request.ownerUid ||
      record.trackId !== request.trackId || record.language !== request.language ||
      (record.status !== "PENDING" && record.status !== "IN_PROGRESS") ||
      record.overview || record.overviewFull || record.readyFields?.overview ||
      (record.storyId && record.storyId !== storyId)) return;
    // Keep an unclaimed request PENDING so a worker can claim it during a rolling
    // deploy. Claiming promotes this same preview without waiting for Genkit.
    return {
      ...fields, ...record, storyId, overview,
      // The full overview replaces this sentence after a few seconds.
      // Keep its origin with the private request for delayed reporting.
      review: { ...record.review, storyId, trackId: fields.trackId, language: fields.language,
        opening: overview, openingVersion: documentKey(overview) },
      sectionNotesStatus: record.sectionNotesStatus ?? "IN_PROGRESS",
      status: record.worker ? "IN_PROGRESS" : record.status,
      updatedAt: fields.updatedAt,
    };
  }, undefined, false);
  if (!result.committed || !result.snapshot.exists()) return "superseded";
  return result.snapshot.val().status === "PENDING" ? "queued" : "published";
}

async function prepareOpening(request: OpeningRequest, storyId: string, signal: AbortSignal, generate: typeof generateOpening) {
  const { language, trackId } = request;
  const input = await reserveOpening(request, storyId, signal);
  if (!input) return "skipped";
  signal.throwIfAborted();
  const overview = await generate({ language, lyrics: input.lyrics }, signal);
  if (!overview) return "unavailable";
  return { fields: storyFields(input.track, trackId, language, input.provider), overview };
}

// Coalesce overlapping requests on the same instance. Only the public song data
// is shared. Each caller still checks and writes its own active RTDB attempt.
interface SharedOpening {
  controller: AbortController;
  pending: ReturnType<typeof prepareOpening>;
  readers: number;
}
const inFlight = new Map<string, SharedOpening>();

function joinOpening(request: OpeningRequest, storyId: string, signal: AbortSignal, generate: typeof generateOpening) {
  let shared = inFlight.get(storyId);
  if (!shared) {
    const controller = new AbortController();
    const pending = prepareOpening(request, storyId, controller.signal, generate);
    shared = { controller, pending, readers: 0 };
    inFlight.set(storyId, shared);
    const clear = () => { if (inFlight.get(storyId) === shared) inFlight.delete(storyId); };
    void pending.then(clear, clear);
  }
  const entry = shared;
  entry.readers++;
  signal.addEventListener("abort", () => {
    // An earlier translation only releases that reader, never a different
    // listener who still needs this same one-shot model response.
    if (--entry.readers === 0) {
      if (inFlight.get(storyId) === entry) inFlight.delete(storyId);
      entry.controller.abort();
    }
  }, { once: true });
  return entry.pending;
}

async function tryOpening(request: OpeningRequest, signal: AbortSignal, generate: typeof generateOpening) {
  const storyId = documentKey(request.trackId, request.language, "bot");
  const result = await joinOpening(request, storyId, signal, generate);
  if (typeof result === "string") return result;
  signal.throwIfAborted();
  return publishOpening(request, result.fields, storyId, result.overview, signal);
}

export async function startOpening(request: OpeningRequest, generate = generateOpening, timeoutMs = 3_500) {
  const start = Date.now();
  const controller = new AbortController();
  let timeout: NodeJS.Timeout | undefined;
  let observe: ((snapshot: DataSnapshot) => void) | undefined;
  try {
    // The installed player subscribes after the callable returns. Stop waiting
    // as soon as the full worker supplies anything the player can already read.
    const ready = new Promise<"superseded">((resolve, reject) => {
      observe = snapshot => {
        const data = snapshot.val();
        if (data?.attempt !== request.attempt || data?.ownerUid !== request.ownerUid ||
          data.status === "FAILED" || data.status === "FINISHED" || data.overviewFull ||
          data.readyFields?.overview || data.readyFields?.lyricTranslations || data.readyFields?.sectionNotes) {
          resolve("superseded");
        }
      };
      request.ref.on("value", observe, reject);
    });
    const outcome = await Promise.race([
      ready,
      tryOpening(request, controller.signal, generate),
      new Promise<"timeout">(resolve => {
        timeout = setTimeout(() => {
          resolve("timeout");
          controller.abort();
        }, timeoutMs);
      }),
    ]);
    logger.info("Story opening", { outcome, elapsedMs: Date.now() - start });
    return outcome;
  } catch (error) {
    logger.warn("Story opening", {
      outcome: "failed", elapsedMs: Date.now() - start,
      ...(error instanceof OpeningResponseError ? { status: error.status } : {}),
    });
    return "failed";
  } finally {
    clearTimeout(timeout);
    if (observe) request.ref.off("value", observe);
    controller.abort();
  }
}
