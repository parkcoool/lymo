const FLASH = "gemini-3.8-flash";
const FLASH_LITE = "gemini-3.5-flash-lite";
// The transient opening never changes a saved story or its checkpoint key.
export const openingModel = FLASH_LITE;
export const artistSpellingModel = FLASH_LITE;
const route = { provider: "vertexai", providerRoute: "vertex-global-adc" } as const;

export const aiModels = {
  lyricTranslations: { ...route, modelId: FLASH, promptVersion: "translation-6" },
  wordNotes: { ...route, modelId: FLASH, promptVersion: "word-notes-4" },
  overview: { ...route, modelId: FLASH, promptVersion: "overview-4" },
  sectionNotes: { ...route, modelId: FLASH, promptVersion: "section-notes-4" },
  sectionBreaks: { ...route, modelId: FLASH_LITE, promptVersion: "section-breaks-3" },
  notification: { ...route, modelId: FLASH_LITE, promptVersion: "notification-3" },
} as const;

// A retry should survive a slow or overloaded primary route. Keep line
// translation on the full model, and allow a cheaper retry only for prose.
export function commentaryModel(task: "overview" | "sectionNotes", attempt: number) {
  const primary = aiModels[task];
  const modelId = attempt === 0 ? primary.modelId : FLASH_LITE;
  return {
    modelId,
    model: `${primary.provider}/${modelId}`,
    thinkingLevel: attempt === 0 ? "LOW" : "MINIMAL",
  } as const;
}

export function modelName(task: keyof typeof aiModels) {
  const { provider, modelId } = aiModels[task];
  return `${provider}/${modelId}`;
}
