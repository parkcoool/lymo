import { StyleSheet } from "react-native";

import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

export const styles = StyleSheet.create({
  report: { flexDirection: "row", minHeight: 48, alignItems: "center", alignSelf: "flex-start", gap: 7 },
  wrapper: { gap: 6, paddingTop: 19, marginTop: 22, marginHorizontal: 23, borderTopWidth: 0.7, borderColor: colors.divider },
  top: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 },
  author: { fontSize: 14, fontFamily: face.medium, color: colors.onBackground, maxWidth: "84%" },
  warning: { fontSize: 13, fontFamily: face.regular, color: colors.onBackgroundSubtle, lineHeight: 19 },
  statText: { fontSize: 13, fontFamily: face.regular, color: colors.onBackgroundSubtle, flexShrink: 1 },
  statContent: { justifyContent: "center", minWidth: 48, minHeight: 48, alignItems: "center", maxWidth: "21%", gap: 2 },
});
