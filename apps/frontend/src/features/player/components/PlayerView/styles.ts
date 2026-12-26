import { StyleSheet } from "react-native";

import { colors } from "@/shared/constants/colors";

export const styles = StyleSheet.create({
  wrapper: { flex: 1, backgroundColor: colors.background },
  viewport: { flex: 1, position: "relative" },
  topContent: { gap: 14, paddingBottom: 4 },
  content: { flex: 1 },
  modes: { paddingHorizontal: 20 },
  loading: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 20, paddingTop: 8 },
  status: { color: colors.onBackgroundSubtle, fontSize: 15, flex: 1 },
  helper: { color: colors.onBackgroundSubtle, fontSize: 14, paddingHorizontal: 20, lineHeight: 21 },
  alternate: { flexDirection: "row", gap: 6, alignSelf: "flex-start", minHeight: 44, alignItems: "center", paddingHorizontal: 20 },
  action: { color: colors.accent, fontSize: 14, fontWeight: "600" },
});
