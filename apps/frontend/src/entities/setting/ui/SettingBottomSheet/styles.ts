import { StyleSheet } from "react-native";

import { colors } from "@/shared/constants/colors";

export const styles = StyleSheet.create({
  wrapper: {
    marginHorizontal: 8,
  },

  modalBackground: {
    borderRadius: 24,
    backgroundColor: colors.surface,
  },

  modalHandleIndicator: {
    backgroundColor: colors.onBackgroundSubtle,
  },

  content: {
    paddingBottom: 10,
    borderRadius: 20,
  },
});
