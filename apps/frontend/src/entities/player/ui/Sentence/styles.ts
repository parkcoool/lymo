import { StyleSheet } from "react-native";

import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

export const styles = StyleSheet.create({
  box: { paddingHorizontal: 23, marginVertical: 3 },
  line: { flexDirection: "row", alignItems: "center", minHeight: 49, gap: 8, paddingVertical: 10 },
  pressed: { opacity: 0.62 },
  marker: { position: "absolute", width: 3, borderRadius: 2, left: -14, backgroundColor: colors.accent,
    top: 15, bottom: 15 },
  container: { gap: 4, flex: 1 },
  sentence: { fontFamily: face.bold, letterSpacing: -0.46, color: "#D7D5D4" },
  translation: { fontFamily: face.regular, color: colors.onBackgroundSubtle, letterSpacing: -0.35 },
  current: { color: colors.accent },
  lit: { color: "#FFF7EE", fontFamily: face.medium },
  highlight: { textDecorationLine: "underline", textDecorationColor: colors.accent },
  note: { flexDirection: "row", columnGap: 10, flexWrap: "wrap", alignItems: "baseline",
    marginBottom: 6, minHeight: 31, paddingVertical: 3 },
  word: { color: "#ECB397", fontFamily: face.medium, letterSpacing: -0.15 },
  meaning: { flexBasis: 150, flexGrow: 1, color: colors.onBackgroundSubtle, fontFamily: face.regular, letterSpacing: -0.3 },
  reveal: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 6, minHeight: 44,
    paddingRight: 14 },
  revealText: { color: colors.accent, fontSize: 14, fontFamily: face.medium, letterSpacing: -0.25 },
});
