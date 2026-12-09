const FLASH = "gemini-3.8-flash";
const FLASH_LITE = "gemini-3.5-flash-lite";

export const aiModels = {
  lyricTranslations: { provider: "googleai", modelId: FLASH, promptVersion: "translation-2" },
  wordNotes: { provider: "googleai", modelId: FLASH, promptVersion: "word-notes-2" },
  overview: { provider: "vertexai", modelId: FLASH, promptVersion: "overview-2" },
  sectionNotes: { provider: "vertexai", modelId: FLASH, promptVersion: "section-notes-2" },
  sectionBreaks: { provider: "googleai", modelId: FLASH_LITE, promptVersion: "section-breaks-2" },
  notification: { provider: "googleai", modelId: FLASH_LITE, promptVersion: "notification-3" },
} as const;

export function modelName(task: keyof typeof aiModels) {
  const { provider, modelId } = aiModels[task];
  return `${provider}/${modelId}`;
}
