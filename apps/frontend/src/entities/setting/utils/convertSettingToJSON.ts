import { Setting, SettingJSON } from "../models/types";

export default function convertSettingToJSON(setting: Setting): SettingJSON {
  return {
    language: setting.language,
    showSectionNotes: setting.showSectionNotes,
    sync: Object.fromEntries(setting.sync),
  };
}
