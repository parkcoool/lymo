import { StyleSheet } from "react-native";

import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

export const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: 23, paddingBottom: 32, maxWidth: 740, width: "100%", alignSelf: "center" },
  group: { fontSize: 14, fontFamily: face.medium, color: colors.accent,
    marginTop: 23, marginBottom: 7, letterSpacing: -0.32 },
  itemContainer: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#FFFFFF30", paddingBottom: 13 },
  footnote: { fontFamily: face.regular, fontSize: 13, lineHeight: 20, color: colors.onBackgroundSubtle,
    marginTop: 13, letterSpacing: -0.22 },
  version: { marginTop: 25, color: colors.onBackgroundSubtle, textAlign: "center", fontSize: 13, fontFamily: face.medium },
});
