import { StyleSheet } from "react-native";

import { colors } from "@/shared/constants/colors";

export const styles = StyleSheet.create({
  container: {
    paddingBottom: 100,
  },

  lyrics: {
    paddingHorizontal: 8,
  },

  sectionStart: {
    paddingTop: 12,
  },

  sentence: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },

  lyricsProviderWrapper: {
    paddingHorizontal: 16,
  },

  lyricsProviderText: {
    fontSize: 12,
    marginHorizontal: 8,
    color: colors.onBackgroundSubtle,
  },
});
