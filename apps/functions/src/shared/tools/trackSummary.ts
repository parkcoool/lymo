import { Track, TrackSummarySchema } from "@lymo/schemas/doc";
import admin from "firebase-admin";
import { DocumentSnapshot, Transaction, UpdateData } from "firebase-admin/firestore";

import { catalogTerms } from "./catalogTerms";

export function trackSummary(track: Track) {
  const summary = TrackSummarySchema.parse(track);
  const lines = track.lyrics?.lrclib ?? Object.values(track.lyrics ?? {}).find(value => value?.length);
  return {
    ...summary,
    searchTerms: catalogTerms(summary.title, summary.artists),
    ...(lines?.length && {
      lineCount: lines.length,
      firstLineAt: track.lyricsTiming === "plain" ? null : (lines[0]?.start ?? null),
    }),
  };
}

export function updateTrackStats(
  tx: Transaction,
  snapshot: DocumentSnapshot,
  field: "favoriteCount" | "viewCount",
  delta: number
) {
  const track = snapshot.data() as Track | undefined;
  if (!track) return;

  const stats = { ...track.stats, [field]: countAfter(track.stats[field], delta) };
  const summaryRef = admin.firestore().collection("trackSummaries").doc(snapshot.id);
  tx.update(snapshot.ref, { stats } as UpdateData<Track>);
  tx.set(summaryRef, trackSummary({ ...track, stats }));
}

export function countAfter(value: unknown, delta: number) {
  const count = typeof value === "number" && Number.isSafeInteger(value) ? value : 0;
  return Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, count + delta));
}
