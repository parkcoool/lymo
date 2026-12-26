import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { type Language, LanguageSchema } from "@lymo/schemas/shared";
import { Text, TouchableOpacity, View } from "react-native";

import { useSettingStore } from "@/entities/setting/models/settingStore";
import getLanguageName from "@/entities/setting/utils/getLanguageName";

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
          style={[styles.items, isSelected(language) ? styles.selected : {}]}
          onPress={() => handleSelectLanguage(language)}
        >
          <Text style={styles.itemText}>{getLanguageName(language)}</Text>
          {isSelected(language) && (
            <MaterialIcons name="check" size={20} style={styles.checkIcon} />
          )}
        </TouchableOpacity>
      ))}
    </View>
  );
}
