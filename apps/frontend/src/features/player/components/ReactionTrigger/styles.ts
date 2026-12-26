import { StyleSheet } from "react-native";

import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

export const styles = StyleSheet.create({
  trigger: { position: "absolute", right: 18, zIndex: 10 },
  button: { width: 50, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center",
    borderWidth: 1, borderColor: "#6B4840", backgroundColor: "#322421", elevation: 6 },
  body: { paddingHorizontal: 18, paddingBottom: 13 },
  meta: { flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: 4, marginBottom: 20 },
  stamp: { flexDirection: "row", gap: 5, alignItems: "center", backgroundColor: colors.primaryBackground,
    borderRadius: 17, paddingVertical: 5, paddingHorizontal: 10 },
  time: { color: colors.accent, fontFamily: face.bold, fontSize: 13, fontVariant: ["tabular-nums"] },
  detail: { color: colors.onSurfaceSubtle, fontSize: 14, fontFamily: face.regular, flexShrink: 1, letterSpacing: -0.33 },
  grid: { flexDirection: "row", flexWrap: "wrap", alignSelf: "center" },
  tile: { height: 52, borderRadius: 16, backgroundColor: colors.elevated, alignItems: "center", justifyContent: "center" },
  emoji: { fontSize: 25, color: colors.white, includeFontPadding: false },
  pressed: { backgroundColor: "#664432", transform: [{ scale: 0.94 }] },
});
