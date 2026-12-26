import { router } from "expo-router";

import type { AlbumCard } from "./shelf";

export const sampleId = "lymo-demo-walk-v1";

export function openEntry(item: AlbumCard & { line?: number }) {
  router.push({
    pathname: item.trackId === sampleId ? "/sample" : "/player",
    params: { trackId: item.trackId, language: item.language, ...(item.storyId && { storyId: item.storyId }),
      ...(item.line !== undefined && { line: String(item.line) }) },
  });
}
