import type { Setting } from "../models/types";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Restore each preference independently. Consent and notification frequency
// belong to the native store and must never be read from this legacy payload.
export default function parseSettingJSON(value: unknown): Setting {
  const stored = isObject(value) ? value : {};
  const sync = new Map<string, number>();
  if (isObject(stored.sync)) {
    for (const [trackId, offset] of Object.entries(stored.sync)) {
      if (trackId && typeof offset === "number" && Number.isFinite(offset) && Math.abs(offset) <= 10_000) {
        sync.set(trackId, offset);
      }
    }
  }
  return {
    readingMode: stored.readingMode === "listen" || stored.readingMode === "learn" ? stored.readingMode : "interpret",
    textSize: stored.textSize === "large" || stored.textSize === "largest" ? stored.textSize : "regular",
    showOriginal: stored.showOriginal !== false || stored.showTranslation === false,
    showTranslation: stored.showTranslation !== false,
    autoFollow: stored.autoFollow !== false,
    language: stored.language === "en" ? "en" : "ko",
    showSectionNotes: typeof stored.showSectionNotes === "boolean" ? stored.showSectionNotes : true,
    sync,
  };
}

export function readStoredSetting(raw: string | null): Setting {
  let parsed: unknown;
  try {
    parsed = raw && JSON.parse(raw);
  } catch {
    // A malformed value does not get better if we keep retrying the same read.
    parsed = null;
  }
  return parseSettingJSON(parsed);
}
