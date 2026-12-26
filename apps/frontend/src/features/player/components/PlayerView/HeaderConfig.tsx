import type { Language } from "@lymo/schemas/shared";
import { router, Stack } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import SettingBottomSheet from "@/entities/setting/ui/SettingBottomSheet";
import { languageParams } from "@/features/player/utils/readingLine";
import Glyph, { type IconName } from "@/shared/components/Glyph";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

interface HeaderConfigProps {
  backgroundColor: string;
  title: string;
  trackId?: string;
  language?: Language;
  position?: number;
  sample: boolean;
  settingsOpen: boolean;
  onSettingsChange: (open: boolean) => void;
  onReport?: () => void;
  onDisplay: () => void;
  onFind?: () => void;
}

export default function HeaderConfig({
  backgroundColor, title, trackId, language, position, sample, settingsOpen, onSettingsChange, onReport, onDisplay, onFind,
}: HeaderConfigProps) {

  function button(name: IconName, label: string, onPress: () => void) {
    return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => [styles.icon, pressed && styles.pressed]}>
      <Glyph name={name} size={name === "back" ? 25 : 22} />
    </Pressable>;
  }
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <SafeAreaView edges={["top", "left", "right"]} style={{ backgroundColor }}>
        <View style={styles.header}>
          {button("back", "뒤로 가기", () => router.canGoBack() ? router.back() : router.replace("/"))}
          <Text style={styles.title} numberOfLines={1}>{title}</Text>
          {onFind && button("search", "가사에서 찾기", onFind)}
          {button("text", "읽기 설정", onDisplay)}
          {!sample && button("tune", "설정 열기", () => onSettingsChange(true))}
        </View>
      </SafeAreaView>
      {!sample && settingsOpen && <SettingBottomSheet trackId={trackId} language={language} onReport={onReport}
        onSelectLanguage={next => {
          if (next !== language) router.setParams(languageParams(next, position));
        }}
        onDismiss={() => onSettingsChange(false)} />}
    </>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", minHeight: 53, paddingHorizontal: 7 },
  title: { flex: 1, fontSize: 15, fontFamily: face.medium, letterSpacing: -0.38, color: colors.onSurface, marginHorizontal: 4 },
  icon: { width: 47, minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 24 },
  pressed: { opacity: 0.52 },
});
