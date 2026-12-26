import { StyleSheet } from "react-native";

import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

export const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    left: "50%",
    transform: "translate(-50%)",
  },

  button: {
    minHeight: 46,
    paddingHorizontal: 17,
    flexDirection: "row",
    gap: 8,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFF8F1",
    elevation: 6,
  },

  text: {
    fontFamily: face.bold,
    letterSpacing: -0.35,
    fontSize: 14,
    color: colors.black,
  },

  icon: {
    color: colors.black,
  },
});
