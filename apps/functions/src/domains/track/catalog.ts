import { TrackSchema, TrackSummarySchema } from "@lymo/schemas/doc";
import {
  CatalogSearchInputSchema,
  CatalogSelectionSchema,
  TrackIdSchema,
  type CatalogItem,
  type CatalogSearchOutput,
  type CatalogSelectionOutput,
} from "@lymo/schemas/functions";
import admin from "firebase-admin";
import { logger } from "firebase-functions";
import { HttpsError, onCall } from "firebase-functions/https";

import { fetchSelection, searchCatalogProvider } from "@/integrations/lrclib/tools/searchLRCLib";
import { authenticatedInput, enforceAppCheck, takeQuota } from "@/shared/http/callable";
import { catalogWords } from "@/shared/tools/catalogTerms";
import { createTrackDoc } from "@/shared/tools/createTrackDoc";
import { getTrackDoc } from "@/shared/tools/getTrackDoc";
import { providerSearch } from "@/shared/tools/recordingIndex";
import { findRecording } from "@/shared/tools/resolveTrack";

const HOUR = 3_600_000;

async function savedItems(query: string): Promise<CatalogItem[]> {
  const words = catalogWords(query);
  if (!words.length) return [];
  const longest = words.reduce((best, word) => word.length > best.length ? word : best);
  const prefix = Array.from(longest).slice(0, 12).join("");
  const page = await admin.firestore().collection("trackSummaries")
    .where("searchTerms", "array-contains", prefix).limit(40)
    .select("title", "artists", "album", "albumArt", "durationInSeconds", "lyricsTiming").get();
  return page.docs.flatMap(doc => {
    const parsed = cardFields.safeParse(doc.data());
    if (!parsed.success || !TrackIdSchema.safeParse(doc.id).success) return [];
    const { title, artists, album, albumArt, durationInSeconds, lyricsTiming } = parsed.data;
    const text = catalogWords([title, ...artists].join(" ")).join("");
    if (!words.every(word => text.includes(word))) return [];
    return [{
      source: "saved" as const, trackId: doc.id, title, artists, album, albumArt: thumbnail(albumArt),
      durationInSeconds, timed: lyricsTiming !== "plain",
    }];
  }).slice(0, 20);
}

const cardFields = TrackSummarySchema.pick({
  title: true, artists: true, album: true, albumArt: true, durationInSeconds: true, lyricsTiming: true,
});

function thumbnail(value: string) {
  return value.startsWith("https://") && value.length <= 2048 ? value : "";
}

export function mergeResults(saved: CatalogItem[], provider: CatalogItem[]) {
  const seen = new Set<string>();
  return [...saved, ...provider].filter(item => {
    const key = JSON.stringify([item.title, item.artists, item.album, item.durationInSeconds, item.timed])
      .normalize("NFKC").toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export const searchCatalog = onCall({ enforceAppCheck }, async (request): Promise<CatalogSearchOutput> => {
  const { uid, input } = authenticatedInput(request, CatalogSearchInputSchema);
  await takeQuota("searchCatalog", uid, 90, HOUR, 2000);
  const { query } = input;
  const [saved, provider] = await Promise.allSettled([
    savedItems(query),
    input.catalogOnly ? Promise.resolve([]) : searchCatalogProvider(query),
  ]);
  if (saved.status === "rejected" && (provider.status === "rejected" || !provider.value.length)) {
    throw new HttpsError("unavailable", "곡 목록을 불러오지 못했어요.");
  }
  const items = mergeResults(saved.status === "fulfilled" ? saved.value : [],
    provider.status === "fulfilled" ? provider.value : []);
  const providerUnavailable = provider.status === "rejected" || saved.status === "rejected";
  logger.info("Catalog search", { resultCount: items.length, providerUnavailable });
  return { items, providerUnavailable };
});

export const openCatalogTrack = onCall({ enforceAppCheck }, async (request): Promise<CatalogSelectionOutput> => {
  const { uid, input } = authenticatedInput(request, CatalogSelectionSchema);
  await takeQuota("openCatalogTrack", uid, 40, HOUR, 1200);
  const match = await fetchSelection(input.providerId, input.fingerprint).catch(() => {
    throw new HttpsError("unavailable", "곡 정보를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.");
  });
  if (!match) throw new HttpsError("not-found", "곡 정보가 바뀌었어요. 다시 검색해 주세요.");
  // A manual opening never writes the phone's MediaSession cache. A choice
  // from the catalog is not proof that these lyrics match the current session.
  const saved = match.timed
    ? await findRecording(providerSearch(match.fields)) : await getTrackDoc({ trackId: match.id });
  if (saved) return { trackId: saved.id, timed: saved.data.lyricsTiming !== "plain" };
  const data = TrackSchema.parse({
    ...match.fields, lyrics: { lrclib: match.lyrics },
    createdAt: new Date().toISOString(), stats: { favoriteCount: 0, viewCount: 0 }, storyCount: 0,
  });
  const track = await createTrackDoc(match.id, data);
  return { trackId: track.id, timed: track.data.lyricsTiming !== "plain" };
});
