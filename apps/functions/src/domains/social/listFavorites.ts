import { StorySchema } from "@lymo/schemas/doc";
import { FavoritePageInputSchema, TrackIdSchema, type FavoritePage } from "@lymo/schemas/functions";
import admin from "firebase-admin";
import { HttpsError, onCall } from "firebase-functions/https";

import { authenticatedInput, enforceAppCheck, takeQuota } from "@/shared/http/callable";

const pageSize = 24;
const card = StorySchema.pick({
  trackId: true, trackTitle: true, trackArtists: true, trackAlbumArt: true, language: true,
});

// Clients may get their per-story favorite but may not list other people's
// records. The UID, document path and stored owner must all agree.
export const listFavorites = onCall({ enforceAppCheck }, async (request): Promise<FavoritePage> => {
  const { uid, input } = authenticatedInput(request, FavoritePageInputSchema);
  await takeQuota("listFavorites", uid, 120, 3_600_000);
  const db = admin.firestore();
  let query = db.collectionGroup("favorites").where("userId", "==", uid)
    .orderBy("createdAt", "desc").limit(pageSize + 1);
  if (input.after) {
    const cursor = await db.collection("stories").doc(input.after).collection("favorites").doc(uid).get();
    if (cursor.get("userId") !== uid || !cursor.get("createdAt")) {
      throw new HttpsError("failed-precondition", "목록이 바뀌었어요. 새로고침해 주세요.");
    }
    query = query.startAfter(cursor);
  }
  const { docs } = await query.get();
  const refs = docs.slice(0, pageSize).flatMap(doc => {
    const parent = doc.ref.parent.parent;
    if (!parent || doc.id !== uid || parent.parent.path !== "stories" ||
      !TrackIdSchema.safeParse(parent.id).success) return [];
    return [parent];
  });
  if (!refs.length) return { items: [], next: null };
  const snapshots = await db.getAll(...refs, { fieldMask: Object.keys(card.shape) });
  const items = snapshots.flatMap(doc => {
    const parsed = card.safeParse(doc.data());
    if (!parsed.success || !TrackIdSchema.safeParse(parsed.data.trackId).success) return [];
    const { trackId, trackTitle, trackArtists, trackAlbumArt, language } = parsed.data;
    const albumArt = trackAlbumArt.startsWith("https://") && trackAlbumArt.length <= 2048 ? trackAlbumArt : "";
    return [{ storyId: doc.id, trackId, title: trackTitle, artists: trackArtists, albumArt, language }];
  });
  return { items, next: docs.length > pageSize ? refs[refs.length - 1].id : null };
});
