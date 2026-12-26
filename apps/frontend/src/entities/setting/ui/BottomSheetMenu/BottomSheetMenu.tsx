import type { Language } from "@lymo/schemas/shared";
import { View } from "react-native";

import { useSettingStore } from "@/entities/setting/models/settingStore";
import type { SettingViews } from "@/entities/setting/models/types";
import getLanguageName from "@/entities/setting/utils/getLanguageName";
import getSyncText from "@/entities/setting/utils/getSyncText";

import MenuItem from "./MenuItem";
import { styles } from "./styles";
import ToggleItem from "./ToggleItem";

interface SettingMenuProps {
  setView: (view: SettingViews) => void;
  trackId?: string;
  language?: Language;
  onReport?: () => void;
}

export default function BottomSheetMenu({ setView, trackId, language, onReport }: SettingMenuProps) {
  const { setting, updateSetting } = useSettingStore();

  return (
    <View style={styles.container}>
      {/* 곡 별 가사 싱크 */}
      {trackId && (
        <MenuItem
          icon="sync"
          label="곡별 가사 싱크"
          content={getSyncText(setting.sync.get(trackId) ?? 0)}
          onPress={() => setView("sync")}
        />
      )}

      {/* 번역 대상 언어 */}
      <MenuItem
        icon="globe"
        label="번역 대상 언어"
        content={getLanguageName(language ?? setting.language)}
        onPress={() => setView("language")}
      />

      {setting.readingMode !== "listen" && <ToggleItem
        icon="spark"
        label="문단 이해하기"
        value={setting.showSectionNotes}
        onValueChange={(value) => updateSetting((prev) => ({ ...prev, showSectionNotes: value }))}
      />}
      {onReport && <MenuItem icon="flag" label="AI 해석 신고" onPress={onReport} />}
    </View>
  );
}
