import { Setting, SettingJSON } from "../models/types";

export default function convertSettingToJSON(setting: Setting): SettingJSON {
  return {
    readingMode: setting.readingMode,
    textSize: setting.textSize,
    showOriginal: setting.showOriginal,
    showTranslation: setting.showTranslation,
    autoFollow: setting.autoFollow,
    language: setting.language,
    showSectionNotes: setting.showSectionNotes,
    sync: Object.fromEntries(setting.sync),
  };
}
