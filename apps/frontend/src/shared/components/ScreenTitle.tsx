import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { router } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "@/shared/constants/colors";

import Logo from "./Logo";

export default function ScreenTitle({ title, action }: { title?: string; action?: ReactNode }) {
  return (
    <View style={styles.header}>
      {!title && <View style={styles.logo}><Logo fill={colors.accent} /></View>}
      <Text accessibilityRole="header" style={styles.title}>{title ?? "Lymo"}</Text>
      {action}
      <Pressable accessibilityRole="button" accessibilityLabel="설정 열기" onPress={() => router.push("/setting")}
        style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
        <MaterialIcons name="settings" color={colors.onBackground} size={23} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 9, paddingLeft: 20, paddingRight: 9, minHeight: 65 },
  logo: { width: 30, height: 30 },
  title: { flex: 1, fontSize: 26, fontWeight: "800", letterSpacing: -0.7, color: colors.white },
  action: { width: 48, height: 48, justifyContent: "center", alignItems: "center", borderRadius: 24 },
  pressed: { backgroundColor: colors.elevated },
});
