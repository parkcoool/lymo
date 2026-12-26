import { router } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

import Glyph from "./Glyph";

export default function ScreenTitle({ title, action }: { title?: string; action?: ReactNode }) {
  return <View style={styles.header}>
    {title ? <Text accessibilityRole="header" style={styles.title}>{title}</Text> :
      <View style={styles.logo}>
        <Text style={styles.brand} allowFontScaling={false} accessibilityRole="header" accessibilityLabel="Lymo">Lymo</Text>
        <View style={styles.dot} />
      </View>}
    {action}
    <Pressable accessibilityRole="button" accessibilityLabel="설정 열기" onPress={() => router.push("/setting")}
      style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
      <Glyph name="settings" weight={1.75} size={24} />
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", paddingLeft: 23, paddingRight: 11, minHeight: 64 },
  logo: { flex: 1, flexDirection: "row", alignItems: "baseline", gap: 3 },
  brand: { color: colors.onBackground, fontFamily: face.brand, fontSize: 31, letterSpacing: -1.85, lineHeight: 44, paddingBottom: 3 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.accent },
  title: { flex: 1, fontSize: 29, lineHeight: 40, fontFamily: face.bold, letterSpacing: -1.2, color: colors.white },
  action: { width: 48, minHeight: 48, justifyContent: "center", alignItems: "center", borderRadius: 24 },
  pressed: { opacity: 0.55 },
});
