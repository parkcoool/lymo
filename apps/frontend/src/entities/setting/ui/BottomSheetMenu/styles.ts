import { StyleSheet } from "react-native";

import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

export const styles = StyleSheet.create({
  container: { padding: 9, paddingHorizontal: 21 },
  itemWrapper: { paddingVertical: 14, minHeight: 58, gap: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  itemLeft: { flexShrink: 1, alignItems: "center", gap: 14, flexDirection: "row" },
  itemText: { flexShrink: 1, fontSize: 16.5, fontFamily: face.medium, letterSpacing: -0.36, color: colors.onBackground },
  itemRight: { maxWidth: "43%", alignItems: "center", gap: 7, flexDirection: "row" },
  itemContent: { flexShrink: 1, fontSize: 15, fontFamily: face.regular, letterSpacing: -0.3, color: colors.onSurfaceSubtle },
});
