import { StyleSheet } from "react-native";

import { colors } from "@/shared/constants/colors";

export const styles = StyleSheet.create({
  container: { width: 45, height: 26, borderRadius: 15, overflow: "hidden" },
  track: { flex: 1, paddingHorizontal: 3, justifyContent: "center" },
  thumb: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.white },
});
