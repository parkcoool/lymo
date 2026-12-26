import { StyleSheet } from "react-native";

import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

export const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 4 },
  indicator: { gap: 3, paddingVertical: 11, alignItems: "center" },
  time: { color: colors.accent, fontFamily: face.brand, fontSize: 43, letterSpacing: -1.7, fontVariant: ["tabular-nums"] },
  unit: { fontSize: 18, fontFamily: face.bold, letterSpacing: -0.28 },
  direction: { color: colors.onSurface, fontSize: 16, lineHeight: 24, fontFamily: face.medium, letterSpacing: -0.3 },
  bottom: { gap: 9 },
  controller: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 5 },
  arrowButton: { backgroundColor: colors.elevated, width: 48, height: 48, borderRadius: 24,
    justifyContent: "center", alignItems: "center" },
  resetButtonWrapper: { paddingVertical: 8 },
  resetButton: { backgroundColor: colors.elevated, paddingVertical: 13, borderRadius: 26, alignItems: "center", minHeight: 48 },
  resetButtonText: { color: colors.onSurface, fontSize: 16, fontFamily: face.medium, letterSpacing: -0.35 },
  labels: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 5 },
  label: { fontSize: 13, fontFamily: face.regular, color: colors.onSurfaceSubtle, flexShrink: 1, letterSpacing: -0.25 },
  tip: { color: colors.onSurfaceSubtle, fontFamily: face.regular, fontSize: 14, letterSpacing: -0.25, lineHeight: 22, textAlign: "center" },
});
