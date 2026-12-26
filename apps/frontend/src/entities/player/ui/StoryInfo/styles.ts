import { StyleSheet } from "react-native";

import { colors } from "@/shared/constants/colors";

export const styles = StyleSheet.create({
  wrapper: { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, gap: 10, minHeight: 48 },
  byline: { flex: 1, gap: 4 },
  top: { flexDirection: "row", alignItems: "center", gap: 6 },
  author: { fontSize: 14, fontWeight: "700", color: colors.accent, maxWidth: "54%" },
  warning: { fontSize: 12, color: colors.onBackgroundSubtle, lineHeight: 18 },
  statIcon: { color: colors.onSurfaceSubtle },
  filledFavoriteIcon: { color: "#FF8295" },
  statText: { fontSize: 13, fontWeight: "500", color: colors.onSurfaceSubtle, flexShrink: 1 },
  statContent: { flexDirection: "row", gap: 6, paddingHorizontal: 14, minHeight: 46, alignItems: "center",
    justifyContent: "center", backgroundColor: colors.surface, borderRadius: 24, maxWidth: "38%" },
});
