import { StyleSheet } from "react-native";

import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

export const styles = StyleSheet.create({
  container: { padding: 15, paddingHorizontal: 22 },
  title: { fontSize: 21, fontFamily: face.bold, color: colors.white, marginBottom: 13, letterSpacing: -0.6 },
  items: { paddingVertical: 14, gap: 12, flexDirection: "row", alignItems: "center", minHeight: 54 },
  itemText: { flex: 1, fontSize: 17, fontFamily: face.medium, letterSpacing: -0.38, color: colors.onBackground },
  selected: { color: colors.accent },
});
