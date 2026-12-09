import { Setting, SettingJSON } from "../models/types";

export default function parseSettingJSON(settingJSON: SettingJSON): Setting {
  return {
    language: settingJSON.language,
    showSectionNotes: settingJSON.showSectionNotes,
    sync: new Map(Object.entries(settingJSON.sync)),
  };
}
