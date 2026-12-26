import { StyleSheet } from "react-native";

import { colors } from "@/shared/constants/colors";

export const styles = StyleSheet.create({
  box: { borderRadius: 15, paddingHorizontal: 12, marginVertical: 2 },
  line: { flexDirection: "row", alignItems: "center", minHeight: 48, gap: 8, paddingVertical: 10 },
  pressed: { opacity: 0.65 },
  active: { backgroundColor: "#1C3932" },
  marked: { backgroundColor: "#322D48" },
  container: { gap: 3, flex: 1 },
  sentence: { fontWeight: "700", letterSpacing: -0.25, color: "#E8E9EF" },
  translation: { color: colors.onBackgroundSubtle },
  current: { color: colors.accent },
  match: { color: "#D6CDFF" },
  lit: { color: "#F6FFFB" },
  highlight: { textDecorationLine: "underline", textDecorationColor: colors.lavender },
  note: { backgroundColor: "#FFFFFF0D", gap: 2, borderRadius: 13, paddingVertical: 9, paddingHorizontal: 12, marginBottom: 10 },
  word: { color: colors.lavender, fontWeight: "800" },
  meaning: { color: colors.onSurfaceSubtle },
  reveal: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 7, minHeight: 44, paddingRight: 14 },
  revealText: { color: colors.accent, fontSize: 14, fontWeight: "600" },
});
