const FLASH = "gemini-3.8-flash";
const FLASH_LITE = "gemini-3.5-flash-lite";
// The transient opening never changes a saved story or its checkpoint key.
export const openingModel = FLASH_LITE;
const route = { provider: "vertexai", providerRoute: "vertex-global-adc" } as const;

export const aiModels = {
  lyricTranslations: { ...route, modelId: FLASH, promptVersion: "translation-3" },
  wordNotes: { ...route, modelId: FLASH, promptVersion: "word-notes-3" },
  overview: { ...route, modelId: FLASH, promptVersion: "overview-3" },
  sectionNotes: { ...route, modelId: FLASH, promptVersion: "section-notes-3" },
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
