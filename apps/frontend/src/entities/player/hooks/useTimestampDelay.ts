import { useSettingStore } from "@/entities/setting/models/settingStore";

export default function useTimestampDelayInSeconds(trackId?: string) {
  const { setting } = useSettingStore();
  return trackId ? (setting.sync.get(trackId) ?? 0) / 1000 : 0;
}
