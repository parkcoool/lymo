import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import ScreenTitle from "@/shared/components/ScreenTitle";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

interface TrackListStatusProps {
  header?: boolean;
  message?: string;
  onRetry?: () => void;
}

export default function TrackListStatus({ header, message, onRetry }: TrackListStatusProps) {
  return (
    <>
      {header && <SafeAreaView edges={["top"]}><ScreenTitle /></SafeAreaView>}
      <View style={styles.container}>
        {message ? <Text style={styles.text}>{message}</Text> : <ActivityIndicator color={colors.accent} />}
        {onRetry && (
          <Pressable accessibilityRole="button" onPress={onRetry} style={styles.button}>
            <Text style={styles.retry}>다시 시도</Text>
          </Pressable>
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 23, paddingVertical: 15, gap: 6, alignItems: "flex-start" },
  text: { color: colors.onBackgroundSubtle, fontFamily: face.regular, fontSize: 15, lineHeight: 23 },
  button: { minHeight: 44, justifyContent: "center" },
  retry: { color: colors.accent, fontFamily: face.medium, fontSize: 15 },
});
