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
import { catalogQuery } from "@/shared/tools/catalogTerms";
import { createSelectedTrack } from "@/shared/tools/createTrackDoc";

const HOUR = 3_600_000;

async function savedItems(query: string): Promise<CatalogItem[]> {
  const search = catalogQuery(query);
  const summary = admin.firestore().collection("trackSummaries");
  const queryFor = (terms: string[]) => summary.where("searchTerms", "array-contains-any", terms)
    .select("title", "artists", "album", "albumArt", "durationInSeconds", "lyricsTiming", "lineCount", "firstLineAt");
  const exact = queryFor(search.exacts).limit(20).get();
  // Firestore deduplicates documents that match more than one key in
  // array-contains-any. Query the union once, including interior pairs.
  const broad = search.prefixes.length ? queryFor(search.prefixes) : undefined;
  const [matches, first] = await Promise.all([exact, broad?.limit(40).get()]);
  const cards = new Map<string, CatalogItem>();
  const partial = new Map<string, CatalogItem>();
  const selective = !search.hasSymbol && search.prefixes.length > 1 ? search.leadingKeys : [];
  const append = (docs: typeof matches.docs, exactMatch = false) => {
    for (const doc of docs) {
      if (cards.has(doc.id) || partial.has(doc.id)) continue;
      const row = doc.data();
      const parsed = cardFields.safeParse(row);
      if (!parsed.success || !TrackIdSchema.safeParse(doc.id).success) continue;
      const { title, artists, album, albumArt, durationInSeconds, lyricsTiming } = parsed.data;
      if (!search.matches(title, artists)) continue;
      const { lineCount, firstLineAt } = row;
      const hasTiming = lyricsTiming !== "plain" && Number.isFinite(firstLineAt) && firstLineAt >= 0;
      // A full name wins over a prefix, and a prefix over an interior
      // fragment, independent of their relative IDs in the index.
      const preferred = exactMatch || search.startsWithWord(title, artists);
      const results = preferred ? cards : partial;
      results.set(doc.id, {
        source: "saved", trackId: doc.id, title, artists, album, albumArt: thumbnail(albumArt),
        durationInSeconds, timed: lyricsTiming !== "plain",
        ...(Number.isInteger(lineCount) && lineCount > 0 && { lineCount, firstLineAt: hasTiming ? firstLineAt : null }),
      });
    }
  };
  append(matches.docs, true);
  // Scan the union in ID order before specializing. An older or capped
  // index might only include an interior pair for a leading artist match.
  let page = first;
  for (let i = 0; page && broad; i++) {
    append(page.docs);
    if (cards.size >= 20 || page.size < 40) break;
    const cursor = page.docs[page.size - 1];
    if (i < 3) {
      page = await broad.startAfter(cursor).limit(40).get();
      continue;
    }
    // A common word can consume the entire union. Give tied prefixes
    // separate quotas so "the" cannot crowd "sky" out of both passes.
    // Start past the union. Share a budget of 160 returned documents
    // between at most four queries. If a group runs out, spend its
    // remaining slots on groups with more results.
    const count = Math.min(4, selective.length);
    let groups = Array.from({ length: count }, (_, group) => ({
      query: queryFor(selective.filter((_, index) => index % count === group)),
      cursor,
    }));
    let remaining = 160;
    while (groups.length && remaining && cards.size < 20) {
      const batches = await Promise.all(groups.map(async (group, index) => {
        const limit = Math.floor(remaining / groups.length) + Number(index < remaining % groups.length);
        const batch = await group.query.startAfter(group.cursor).limit(limit).get();
        return { group, limit, batch };
      }));
      groups = [];
      for (const { group, limit, batch } of batches) {
        append(batch.docs);
        remaining -= batch.size;
        if (batch.size === limit) groups.push({ query: group.query, cursor: batch.docs[batch.size - 1] });
      }
      groups = groups.slice(0, remaining);
    }
    break;
  }
  return [...cards.values(), ...partial.values()].slice(0, 20);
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
  const search = catalogQuery(query);
  const items = mergeResults(saved.status === "fulfilled" ? saved.value : [],
    provider.status === "fulfilled" ? provider.value.filter(item =>
      !search.hasSymbol || search.matches(item.title, item.artists)) : []);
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
