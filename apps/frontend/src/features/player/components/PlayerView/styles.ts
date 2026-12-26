import { StyleSheet } from "react-native";

import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

export const styles = StyleSheet.create({
  wrapper: { flex: 1, backgroundColor: colors.background },
  topShade: { position: "absolute", left: 0, right: 0, top: 0, height: 11 },
  footShade: { position: "absolute", left: 0, right: 0, bottom: 0, height: 20 },
  viewport: { flex: 1, position: "relative" },
  topContent: { paddingBottom: 4 },
  content: { flex: 1 },
  modes: { paddingHorizontal: 23 },
  loading: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 23, paddingVertical: 11 },
  status: { color: colors.onBackgroundSubtle, fontSize: 15, fontFamily: face.regular, flex: 1 },
  helper: { color: colors.onBackgroundSubtle, fontSize: 14, paddingHorizontal: 23, fontFamily: face.regular, paddingTop: 14, lineHeight: 21 },
  alternate: { flexDirection: "row", gap: 6, alignSelf: "flex-start", minHeight: 44, alignItems: "center", paddingHorizontal: 23 },
  action: { color: colors.accent, fontSize: 14, fontFamily: face.medium },
});
