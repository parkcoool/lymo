import { type Language, LanguageSchema } from "@lymo/schemas/shared";
import { Text, TouchableOpacity, View } from "react-native";

import { useSettingStore } from "@/entities/setting/models/settingStore";
import getLanguageName from "@/entities/setting/utils/getLanguageName";
import Glyph from "@/shared/components/Glyph";
import { colors } from "@/shared/constants/colors";

import { styles } from "./styles";

const languages = LanguageSchema.options;

export default function LanguageSetting({ current, onSelect }: {
  current?: Language; onSelect?: (language: Language) => void;
}) {
  const { setting, updateSetting } = useSettingStore();

  const isSelected = (language: Language) => {
    return (current ?? setting.language) === language;
  };

  const handleSelectLanguage = (language: Language) => {
    updateSetting(prev => ({ ...prev, language }));
    onSelect?.(language);
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>번역 대상 언어</Text>
      {languages.map((language) => (
        <TouchableOpacity
          key={language}
          accessibilityRole="radio"
          accessibilityState={{ checked: isSelected(language) }}
          style={styles.items}
          onPress={() => handleSelectLanguage(language)}
        >
          <Text style={[styles.itemText, isSelected(language) && styles.selected]}>{getLanguageName(language)}</Text>
          {isSelected(language) && (
            <Glyph name="check" size={21} color={colors.accent} />
          )}
        </TouchableOpacity>
      ))}
    </View>
  );
}
