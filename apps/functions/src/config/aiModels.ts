const FLASH = "gemini-3.8-flash";
const FLASH_LITE = "gemini-3.5-flash-lite";
// The transient opening never changes a saved story or its checkpoint key.
export const openingModel = FLASH_LITE;
const route = { provider: "vertexai", providerRoute: "vertex-global-adc" } as const;

export const aiModels = {
  lyricTranslations: { ...route, modelId: FLASH, promptVersion: "translation-2" },
  wordNotes: { ...route, modelId: FLASH, promptVersion: "word-notes-2" },
  overview: { ...route, modelId: FLASH, promptVersion: "overview-2" },
  sectionNotes: { ...route, modelId: FLASH, promptVersion: "section-notes-2" },
  sectionBreaks: { ...route, modelId: FLASH_LITE, promptVersion: "section-breaks-2" },
  notification: { ...route, modelId: FLASH_LITE, promptVersion: "notification-3" },
} as const;

export function modelName(task: keyof typeof aiModels) {
  const { provider, modelId } = aiModels[task];
  return `${provider}/${modelId}`;
}
