import { StyleSheet } from "react-native";

import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

export const styles = StyleSheet.create({
  wrapper: { flexDirection: "row", minHeight: 52, paddingVertical: 12, alignItems: "center", gap: 15 },
  left: { flex: 1, gap: 3 },
  title: { fontSize: 16.5, lineHeight: 22, letterSpacing: -0.45, fontFamily: face.medium, color: colors.onBackground },
  description: { fontFamily: face.regular, letterSpacing: -0.35, fontSize: 14, lineHeight: 20, color: colors.onBackgroundSubtle },
  value: { maxWidth: "41%", fontFamily: face.regular, color: colors.onBackgroundSubtle, fontSize: 15,
    letterSpacing: -0.35, marginRight: -8 },
  disabledWrapper: { opacity: 0.5 },
});
