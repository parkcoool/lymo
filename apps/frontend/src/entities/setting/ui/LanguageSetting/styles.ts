import { StyleSheet } from "react-native";

import { colors } from "@/shared/constants/colors";

export const styles = StyleSheet.create({
  container: {
    display: "flex",
    flexDirection: "column",
    padding: 8,
    alignItems: "stretch",
  },

  title: { fontSize: 17, fontWeight: "700", color: colors.white, marginBottom: 14, marginLeft: 10 },

  items: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    position: "relative",
  },

  itemText: {
    fontSize: 16,
    color: colors.onBackground,
  },

  selected: {
    backgroundColor: colors.primaryBackground,
  },

  checkIcon: {
    color: colors.onBackground,
    position: "absolute",
    right: 16,
  },
});
