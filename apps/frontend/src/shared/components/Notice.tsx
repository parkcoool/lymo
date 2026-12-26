import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

import Glyph, { type IconName } from "./Glyph";

interface Props {
  title: string;
  message?: string;
  action?: string;
  onPress?: () => void;
  icon?: IconName;
  art?: ReactNode;
}

export default function Notice({ title, message, action, onPress, icon, art }: Props) {
  return (
    <View style={styles.container}>
      {art}
      {icon && <View style={styles.art}><Glyph name={icon} size={34} weight={1.55} color={colors.accent} /></View>}
      <Text accessibilityLiveRegion="polite" style={styles.title}>{title}</Text>
      {!!message && <Text style={styles.body}>{message}</Text>}
      {onPress && <Pressable style={({ pressed }) => [styles.action, pressed && styles.pressed]}
        accessibilityRole="button" onPress={onPress}>
        <Text style={styles.label}>{action ?? "다시 시도"}</Text>
      </Pressable>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 12, paddingVertical: 32, gap: 8, alignItems: "center" },
  art: { alignItems: "center", justifyContent: "center", marginBottom: 12 },
  title: { fontSize: 20, fontFamily: face.bold, color: colors.onBackground, textAlign: "center", letterSpacing: -0.6, lineHeight: 28 },
  body: { fontSize: 15, lineHeight: 23, fontFamily: face.regular, color: colors.onBackgroundSubtle, textAlign: "center",
    letterSpacing: -0.32, maxWidth: 295 },
  action: { marginTop: 12, borderRadius: 30, backgroundColor: colors.elevated, minHeight: 46, justifyContent: "center",
    paddingHorizontal: 23, paddingVertical: 9 },
  label: { color: colors.onBackground, fontSize: 15, fontFamily: face.medium, letterSpacing: -0.4 },
  pressed: { opacity: 0.6 },
});
