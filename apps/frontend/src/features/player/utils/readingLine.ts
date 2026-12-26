import type { Language } from "@lymo/schemas/shared";

// A library link refers to one particular edition. Carry the current
// viewport to a different language, never the original route's marker.
export function languageParams(language: Language, position?: number) {
  return { language, storyId: "", line: position === undefined ? "" : String(position) };
}

// A glimpse of line zero below the cover is not a request to skip the intro.
export function readingPosition(mark: number | undefined, playing: number, compact: boolean, visible?: number) {
  if (mark !== undefined) return mark;
  if (playing >= 0) return playing;
  return compact ? visible : undefined;
}

export function readingLine(value: unknown) {
  if (typeof value !== "string" || !/^(0|[1-9]\d{0,2})$/.test(value)) return undefined;
  const index = Number(value);
  return index < 300 ? index : undefined;
}
