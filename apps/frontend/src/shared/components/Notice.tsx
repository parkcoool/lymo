import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "@/shared/constants/colors";

interface Props {
  title: string;
  message?: string;
  action?: string;
  onPress?: () => void;
  icon?: ComponentProps<typeof MaterialIcons>["name"];
}

export default function Notice({ title, message, action, onPress, icon }: Props) {
  return (
    <View style={styles.container}>
      {icon && <View style={styles.art}><MaterialIcons name={icon} size={32} color={colors.accent} /></View>}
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
  art: { borderRadius: 22, backgroundColor: colors.surface, width: 66, height: 66, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  title: { fontSize: 18, fontWeight: "700", color: colors.onBackground, textAlign: "center" },
  body: { fontSize: 15, lineHeight: 23, color: colors.onBackgroundSubtle, textAlign: "center" },
  action: { marginTop: 12, borderRadius: 24, backgroundColor: colors.accent, minHeight: 46, justifyContent: "center", paddingHorizontal: 22 },
  label: { color: colors.accentInk, fontSize: 15, fontWeight: "700" },
  pressed: { opacity: 0.6 },
});
