import { StyleSheet } from "react-native";

import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

export const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { width: "100%", alignSelf: "center", maxWidth: 740, paddingHorizontal: 23, gap: 7, paddingVertical: 14, paddingBottom: 30 },
  title: { color: colors.onSurface, fontFamily: face.bold, fontSize: 21, lineHeight: 30, letterSpacing: -0.55 },
  description: { color: colors.onSurfaceSubtle, fontFamily: face.regular, fontSize: 15, lineHeight: 23, letterSpacing: -0.33 },
  permissionContainer: { gap: 7, paddingTop: 11 },
  optionContainer: { paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#FFFFFF35" },
  option: { paddingVertical: 13, gap: 15, flexDirection: "row", alignItems: "center" },
  disabledOption: { opacity: 0.55 },
  optionLeft: { width: 22, height: 22, borderRadius: 12, borderWidth: 1.5, borderColor: "#77757B", padding: 3.5 },
  selected: { borderColor: colors.accent },
  fill: { width: "100%", height: "100%", borderRadius: 12, backgroundColor: colors.accent },
  invisible: { opacity: 0 },
  optionRight: { gap: 4, flex: 1 },
  optionTitle: { fontSize: 16.5, fontFamily: face.medium, color: colors.onBackground, letterSpacing: -0.35 },
  optionDescription: { fontSize: 14, fontFamily: face.regular, lineHeight: 20, color: colors.onBackgroundSubtle, letterSpacing: -0.25 },
  button: { paddingVertical: 9, alignSelf: "flex-start", flexDirection: "row", gap: 7, justifyContent: "center",
    alignItems: "center", minHeight: 44 },
  buttonText: { color: colors.accent, fontSize: 15, fontFamily: face.medium, letterSpacing: -0.3, flexShrink: 1 },
});
