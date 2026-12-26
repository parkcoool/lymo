import type { ReadingMode, Setting, TextSize } from "../models/types";

export const modes: Record<ReadingMode, string> = { listen: "감상", interpret: "해석", learn: "학습" };
export const sizes: Record<TextSize, string> = { regular: "기본", large: "크게", largest: "더 크게" };

export function readingStyle(size: TextSize) {
  const add = size === "largest" ? 7 : size === "large" ? 3 : 0;
  return {
    sentence: { fontSize: 21 + add, lineHeight: 29 + add * 1.35 },
    translation: { fontSize: 16 + add, lineHeight: 24 + add * 1.35 },
    note: { fontSize: 15 + add, lineHeight: 22 + add * 1.35 },
  };
}

export function toggleText(setting: Setting, field: "showOriginal" | "showTranslation"): Setting {
  const next = { ...setting, [field]: !setting[field] };
  if (!next.showOriginal && !next.showTranslation) {
    next[field === "showOriginal" ? "showTranslation" : "showOriginal"] = true;
  }
  return next;
}
