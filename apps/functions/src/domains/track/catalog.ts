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
import { catalogTerms, catalogWords, symbolKey } from "@/shared/tools/catalogTerms";
import { createSelectedTrack } from "@/shared/tools/createTrackDoc";

const HOUR = 3_600_000;

async function savedItems(query: string): Promise<CatalogItem[]> {
  const words = catalogWords(query);
  const symbol = symbolKey(query);
  if (!words.length && !symbol) return [];
  const longest = words.reduce((best, word) => word.length > best.length ? word : best, "");
  const prefix = Array.from(longest).slice(0, 12).join("");
  const summary = admin.firestore().collection("trackSummaries");
  const queryFor = (term: string) => summary.where("searchTerms", "array-contains", term)
    .select("title", "artists", "album", "albumArt", "durationInSeconds", "lyricsTiming", "lineCount", "firstLineAt");
  const exact = queryFor(symbol ?? ("=" + words.join(""))).limit(20).get();
  const broad = queryFor(prefix).limit(40);
  const [matches, first] = await Promise.all([exact, symbol ? undefined : broad.get()]);
  const cards = new Map<string, CatalogItem>();
  const append = (docs: typeof matches.docs) => {
    for (const doc of docs) {
      const parsed = cardFields.safeParse(doc.data());
      if (cards.has(doc.id) || !parsed.success || !TrackIdSchema.safeParse(doc.id).success) continue;
      const { title, artists, album, albumArt, durationInSeconds, lyricsTiming } = parsed.data;
      const text = catalogWords([title, ...artists].join(" ")).join("");
      if (symbol) {
        if (![title, ...artists].some(name => symbolKey(name) === symbol)) continue;
      } else if (!words.every(word => text.includes(word)) &&
        !catalogTerms(title, artists).includes("=" + words.join(""))) continue;
      const { lineCount, firstLineAt } = doc.data();
      const hasTiming = lyricsTiming !== "plain" && Number.isFinite(firstLineAt) && firstLineAt >= 0;
      cards.set(doc.id, {
        source: "saved", trackId: doc.id, title, artists, album, albumArt: thumbnail(albumArt),
        durationInSeconds, timed: lyricsTiming !== "plain",
        ...(Number.isInteger(lineCount) && lineCount > 0 && { lineCount, firstLineAt: hasTiming ? firstLineAt : null }),
      });
    }
  };
  append(matches.docs);
  let page = first;
  for (let i = 0; page && i < 4; i++) {
    append(page.docs);
    if (cards.size >= 20 || page.size < 40 || i === 3) break;
    page = await broad.startAfter(page.docs[page.size - 1]).get();
  }
  return [...cards.values()].slice(0, 20);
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
    const key = item.source === "saved" ? item.trackId :
      `choice-${item.selection.providerId}-${item.selection.fingerprint}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export const searchCatalog = onCall({ enforceAppCheck }, async (request): Promise<CatalogSearchOutput> => {
  const { uid, input } = authenticatedInput(request, CatalogSearchInputSchema);
  await takeQuota("searchCatalog", uid, 90, HOUR, 2000);
  const started = Date.now();
  const { query } = input;
  const [saved, provider] = await Promise.allSettled([
    savedItems(query),
    input.catalogOnly ? Promise.resolve([]) : searchCatalogProvider(query),
  ]);
  if (saved.status === "rejected" && (provider.status === "rejected" || !provider.value.length)) {
    logger.warn("Catalog search", { elapsedMs: Date.now() - started, resultCount: 0,
      providerUnavailable: true, localOnly: !!input.catalogOnly, outcome: "error" });
    throw new HttpsError("unavailable", "곡 목록을 불러오지 못했어요.");
  }
  const items = mergeResults(saved.status === "fulfilled" ? saved.value : [],
    provider.status === "fulfilled" ? provider.value : []);
  const providerUnavailable = provider.status === "rejected" || saved.status === "rejected";
  logger.info("Catalog search", {
    elapsedMs: Date.now() - started, resultCount: items.length, providerUnavailable,
    localOnly: !!input.catalogOnly, outcome: items.length ? "matched" : providerUnavailable ? "error" : "empty",
  });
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
  const data = TrackSchema.parse({
    ...match.fields, lyrics: { lrclib: match.lyrics },
    createdAt: new Date().toISOString(), stats: { favoriteCount: 0, viewCount: 0 }, storyCount: 0,
  });
  const track = await createSelectedTrack(input.providerId, input.fingerprint, data);
  return { trackId: track.id, timed: track.data.lyricsTiming !== "plain" };
});
