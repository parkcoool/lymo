import { StyleSheet } from "react-native";

import { colors } from "@/shared/constants/colors";

export const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: 18, paddingBottom: 30, maxWidth: 740, width: "100%", alignSelf: "center" },
  group: { fontSize: 14, fontWeight: "700", color: colors.accent, marginTop: 19, marginBottom: 9, paddingHorizontal: 5 },
  itemContainer: { backgroundColor: colors.surface, borderRadius: 19, paddingVertical: 2 },
  icon: { color: colors.onSurfaceSubtle },
  footnote: { fontSize: 13, lineHeight: 21, color: colors.onBackgroundSubtle, paddingHorizontal: 6, marginVertical: 16 },
  version: { marginTop: 23, color: colors.onBackgroundSubtle, textAlign: "center", fontSize: 13 },
});
