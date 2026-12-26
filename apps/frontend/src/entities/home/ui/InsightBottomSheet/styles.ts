import { StyleSheet } from "react-native";

import { colors } from "@/shared/constants/colors";

export const styles = StyleSheet.create({
  wrapper: {
    marginHorizontal: 8,
  },

  modalBackground: {
    backgroundColor: colors.background,
  },

  modalHandleIndicator: {
    backgroundColor: colors.onBackgroundSubtle,
  },

  content: {
    borderRadius: 12,
    padding: 20,
    backgroundColor: colors.background,
  },

  top: {
    gap: 9,
  },

  title: {
    fontSize: 20,
    fontWeight: 600,
    color: colors.onBackground,
  },

  description: {
    fontSize: 15,
    lineHeight: 23,
    color: colors.onBackgroundSubtle,
  },

  footer: {
    alignSelf: "stretch",
    gap: 8,
  },

  button: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accent,
    borderRadius: 16,
    minHeight: 44,
  },

  secondaryButton: {
    backgroundColor: colors.background,
    borderColor: colors.onBackgroundSubtle,
    borderWidth: 1,
  },

  secondaryText: { color: colors.onSurface },

  buttonIcon: {
    color: colors.accentInk,
  },

  buttonText: {
    color: colors.accentInk,
    fontSize: 14,
    fontWeight: 700,
  },
});
