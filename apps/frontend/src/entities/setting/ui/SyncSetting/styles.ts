import { StyleSheet } from "react-native";

import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

export const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 4 },
  title: { marginBottom: 4, color: colors.onBackground, fontFamily: face.medium, textAlign: "center", fontSize: 16, letterSpacing: -0.36 },
  syncIndicatorText: { marginVertical: 16, color: colors.accent, fontSize: 20, fontFamily: face.bold, letterSpacing: -0.55,
    textAlign: "center", fontVariant: ["tabular-nums"] },
  bottom: { gap: 9 },
  controller: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 5 },
  arrowButton: { backgroundColor: colors.elevated, width: 48, height: 48, borderRadius: 24,
    justifyContent: "center", alignItems: "center" },
  slider: { flex: 1, minHeight: 48 },
  resetButtonWrapper: { paddingVertical: 8 },
  resetButton: { backgroundColor: colors.elevated, paddingVertical: 13, borderRadius: 26, alignItems: "center", minHeight: 48 },
  resetButtonText: { color: colors.onSurface, fontSize: 16, fontFamily: face.medium, letterSpacing: -0.35 },
  labels: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 5 },
  label: { fontSize: 13, fontFamily: face.regular, color: colors.onSurfaceSubtle, flexShrink: 1, letterSpacing: -0.25 },
  tip: { color: colors.onSurfaceSubtle, fontFamily: face.regular, fontSize: 14, letterSpacing: -0.25, lineHeight: 22, textAlign: "center" },
});
