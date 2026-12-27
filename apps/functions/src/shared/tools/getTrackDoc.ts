import { TrackSchema, type Track } from "@lymo/schemas/doc";
import { TrackIdSchema, type RetrieveTrackInput, type TrackSearch } from "@lymo/schemas/functions";
import admin from "firebase-admin";

import { canFollowRecording } from "@/shared/utils/lyricTiming";
import { catalogTolerance, matchingSymbolCredits } from "@/shared/utils/trackMatch";

import { getCachedRecording, spellingKey } from "./getRetrieveTrackCacheDoc";
import { recordingScorer } from "./recordingIndex";

function sameRecording(input: TrackSearch, track: Track) {
  const { title, artists, durationInSeconds } = track;
  const score = recordingScorer(input);
  if (score(title, artists, durationInSeconds) >= 1) return true;
  // A player may list just the lead while printing the other artists in
  // the remix title. Check complete, delimited names rather than substrings.
  if (artists.length < 2 || !/\bremix\b/iu.test(title)) return false;
  const words = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const printed = " " + words(input.title) + " ";
  return artists.slice(1).every(name => words(name) && printed.includes(" " + words(name) + " ")) &&
    score(title, [artists[0]], durationInSeconds) >= 1;
}

export async function getTrackDoc(input: RetrieveTrackInput): Promise<{ id: string; data: Track } | null> {
  const cached = "trackId" in input ? null : await getCachedRecording(input);
  const trackId = "trackId" in input ? input.trackId : cached?.trackId;
  if (!trackId || !TrackIdSchema.safeParse(trackId).success) return null;

  const snapshot = await admin.firestore().collection("tracks").doc(trackId).get();
  if (!snapshot.exists) return null;
  const parsed = TrackSchema.safeParse(snapshot.data());
  if (!parsed.success) return null;
  // Old caches can silently alias a studio recording to a concert or cover.
  // Keep explicit links working, but recheck metadata before automatic reuse.
  if ("title" in input) {
    const data = parsed.data;
    if (!canFollowRecording(trackId, data) ||
      !matchingSymbolCredits(input, data.title, data.artists)) return null;
    const verified = cached?.spelling === spellingKey(input, trackId, data);
    const difference = Math.abs(input.durationInSeconds - data.durationInSeconds);
    if (difference > 2) {
      if (!verified || difference > Math.ceil(catalogTolerance(input.durationInSeconds)) ||
        !sameRecording({ ...input, durationInSeconds: data.durationInSeconds }, data)) return null;
    } else if (!verified && !sameRecording(input, data)) return null;
  }
  return { id: snapshot.id, data: parsed.data };
}
