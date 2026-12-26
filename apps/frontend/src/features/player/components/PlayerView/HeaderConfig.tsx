import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import type { Language } from "@lymo/schemas/shared";
import { router, Stack } from "expo-router";
import { useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import SettingBottomSheet from "@/entities/setting/ui/SettingBottomSheet";
import Glyph, { type IconName } from "@/shared/components/Glyph";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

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
          {onToggle ? <Pressable style={({ pressed }) => [styles.status, pressed && styles.pressed]} onPress={onToggle}
            accessibilityRole="button" accessibilityLabel={paused ? "가사 따라가기 시작" : "가사 따라가기 일시정지"}>
            <Glyph name={paused ? "pause" : "wave"} size={17} weight={2} color={colors.accent} />
            <Text style={styles.label} numberOfLines={1}>{title}</Text>
          </Pressable> : <Text style={styles.title} numberOfLines={1}>{title}</Text>}
          {onFind && button("search", "가사에서 찾기", onFind)}
          {button("text", "읽기 설정", onDisplay)}
          {!sample && button("tune", "설정 열기", () => {
            if (!settings.current) return;
            onSettingsChange(true);
            settings.current.present();
          })}
        </View>
      </SafeAreaView>
      {!sample && <SettingBottomSheet ref={settings} trackId={trackId} language={language}
        onSelectLanguage={next => {
          settings.current?.dismiss();
          if (next !== language) router.setParams({ language: next, storyId: "" });
        }}
        onDismiss={() => onSettingsChange(false)} />}
    </>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", minHeight: 53, paddingHorizontal: 7 },
  title: { flex: 1, fontSize: 15, fontFamily: face.medium, letterSpacing: -0.38, color: colors.onSurface, marginHorizontal: 4 },
  status: { flex: 1, minHeight: 48, alignItems: "center", flexDirection: "row", gap: 7, marginRight: 4 },
  label: { flexShrink: 1, color: colors.onSurface, fontFamily: face.medium, fontSize: 15, letterSpacing: -0.38 },
  icon: { width: 47, minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 24 },
  pressed: { opacity: 0.52 },
});
