import { StyleSheet } from "react-native";

import { colors } from "@/shared/constants/colors";

export const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { width: "100%", alignSelf: "center", maxWidth: 740, paddingHorizontal: 20, gap: 10, paddingVertical: 18 },
  title: { color: colors.onSurface, fontWeight: "700", fontSize: 20 },
  description: { color: colors.onSurfaceSubtle, fontSize: 15, lineHeight: 23 },
  permissionContainer: { gap: 12, paddingVertical: 8 },
  optionContainer: { gap: 10, marginTop: 8 },
  option: { padding: 16, gap: 15, flexDirection: "row", alignItems: "center", backgroundColor: colors.surface, borderRadius: 16 },
  disabledOption: { opacity: 0.55 },
  optionLeft: { width: 23, height: 23, borderRadius: 12, borderWidth: 2, borderColor: colors.onBackgroundSubtle, padding: 4 },
  fill: { width: "100%", height: "100%", borderRadius: 12, backgroundColor: colors.accent },
  invisible: { opacity: 0 },
  optionRight: { gap: 4, flex: 1 },
  optionTitle: { fontSize: 16, fontWeight: "700", color: colors.onBackground },
  optionDescription: { fontSize: 14, lineHeight: 21, color: colors.onBackgroundSubtle },
  button: { paddingVertical: 13, paddingHorizontal: 16, flexDirection: "row", gap: 8, justifyContent: "center",
    alignItems: "center", backgroundColor: colors.primaryBackground, borderRadius: 16, minHeight: 48 },
  buttonIcon: { color: colors.accent },
  buttonText: { color: colors.accent, fontSize: 15, fontWeight: "700", flexShrink: 1 },
});
