import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import type { Language } from "@lymo/schemas/shared";
import { router, Stack } from "expo-router";
import { useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import SettingBottomSheet from "@/entities/setting/ui/SettingBottomSheet";
import { colors } from "@/shared/constants/colors";

interface HeaderConfigProps {
  backgroundColor: string;
  title: string;
  trackId?: string;
  language?: Language;
  sample: boolean;
  onSettingsChange: (open: boolean) => void;
  onDisplay: () => void;
  onFind?: () => void;
  onToggle?: () => void;
  paused: boolean;
}

export default function HeaderConfig({
  backgroundColor, title, trackId, language, sample, onSettingsChange, onDisplay, onFind, onToggle, paused,
}: HeaderConfigProps) {
  const settings = useRef<BottomSheetModal>(null);

  function button(name: keyof typeof MaterialIcons.glyphMap, label: string, onPress: () => void, highlight = false) {
    return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => [styles.icon, pressed && styles.pressed]}>
      <MaterialIcons name={name} color={highlight ? colors.accent : colors.onBackground} size={23} />
    </Pressable>;
  }
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <SafeAreaView edges={["top", "left", "right"]} style={{ backgroundColor }}>
        <View style={styles.header}>
          {button("arrow-back", "뒤로 가기", () => router.canGoBack() ? router.back() : router.replace("/"))}
          <Text style={styles.title} numberOfLines={1}>{title}</Text>
          {onToggle && button(paused ? "sync-disabled" : "sync", paused ? "가사 따라가기 시작" : "가사 따라가기 일시정지",
            onToggle, !paused)}
          {onFind && button("search", "가사에서 찾기", onFind)}
          {button("text-fields", "읽기 설정", onDisplay)}
          {!sample && button("settings", "설정 열기", () => {
            if (!settings.current) return;
            onSettingsChange(true);
            settings.current.present();
          })}
        </View>
      </SafeAreaView>
      {!sample && <SettingBottomSheet ref={settings} trackId={trackId} language={language}
        onSelectLanguage={language => {
          settings.current?.dismiss();
          router.setParams({ language });
        }}
        onDismiss={() => onSettingsChange(false)} />}
    </>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", minHeight: 53, paddingHorizontal: 6 },
  title: { flex: 1, fontSize: 16, fontWeight: "700", color: colors.onBackground, marginHorizontal: 6 },
  icon: { width: 45, minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 24 },
  pressed: { backgroundColor: "#FFFFFF20" },
});
