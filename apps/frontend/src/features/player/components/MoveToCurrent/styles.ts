import { StyleSheet } from "react-native";

import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

export const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    // Reserve the 50 dp reaction button, its 18 dp inset and an 8 dp gap.
    left: 76,
    right: 76,
    alignItems: "center",
  },

  button: {
    minHeight: 48,
    maxWidth: "100%",
    paddingHorizontal: 14,
    paddingVertical: 6,
    flexDirection: "row",
    gap: 8,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFF8F1",
    elevation: 6,
  },

  text: {
    flexShrink: 1,
    fontFamily: face.bold,
    letterSpacing: -0.35,
    fontSize: 14,
    color: colors.black,
  },

  pressed: { backgroundColor: colors.accent },
});
