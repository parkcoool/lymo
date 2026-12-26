import { StyleSheet } from "react-native";

import { colors } from "@/shared/constants/colors";

export const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingVertical: 10 },
  syncIndicatorText: { marginVertical: 12, color: colors.accent, fontSize: 18, fontWeight: "700",
    textAlign: "center", fontVariant: ["tabular-nums"] },
  bottom: { gap: 10 },
  controller: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 5 },
  arrowButton: { backgroundColor: colors.elevated, width: 48, height: 48, borderRadius: 24,
    justifyContent: "center", alignItems: "center" },
  arrowIcon: { color: colors.accent },
  slider: { flex: 1, minHeight: 48 },
  resetButtonWrapper: { paddingVertical: 8 },
  resetButton: { backgroundColor: colors.elevated, paddingVertical: 13, borderRadius: 14, alignItems: "center", minHeight: 48 },
  resetButtonText: { color: colors.onSurface, fontSize: 16, fontWeight: "600" },
  labels: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 5 },
  label: { fontSize: 13, color: colors.onSurfaceSubtle, flexShrink: 1 },
  tip: { color: colors.onSurfaceSubtle, fontSize: 14, lineHeight: 22, textAlign: "center" },
});
