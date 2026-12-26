import { StyleSheet } from "react-native";

import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

export const styles = StyleSheet.create({
  wrapper: { marginHorizontal: 8 },
  modalBackground: { backgroundColor: colors.surface, borderRadius: 26 },
  modalHandleIndicator: { backgroundColor: colors.onBackgroundSubtle },
  content: { paddingHorizontal: 22, paddingVertical: 5, gap: 9 },
  top: { gap: 9 },
  title: { fontSize: 21, fontFamily: face.bold, lineHeight: 28, letterSpacing: -0.6, color: colors.onBackground },
  description: { fontSize: 15, lineHeight: 23, fontFamily: face.regular, color: colors.onSurfaceSubtle, letterSpacing: -0.33 },
  footer: { alignSelf: "stretch", gap: 4 },
  button: { paddingVertical: 12, paddingHorizontal: 16, flexDirection: "row", gap: 8, alignItems: "center",
    justifyContent: "center", backgroundColor: colors.accent, borderRadius: 30, minHeight: 49 },
  secondaryButton: { backgroundColor: "transparent" },
  secondaryText: { color: colors.onSurface },
  buttonText: { color: "#191617", fontSize: 16, fontFamily: face.bold, letterSpacing: -0.35 },
});
