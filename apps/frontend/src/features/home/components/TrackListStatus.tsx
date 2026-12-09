import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "@/shared/constants/colors";

interface TrackListStatusProps {
  message?: string;
  onRetry?: () => void;
}

export default function TrackListStatus({ message, onRetry }: TrackListStatusProps) {
  return (
    <View style={styles.container}>
      {message ? <Text style={styles.text}>{message}</Text> : <ActivityIndicator />}
      {onRetry && (
        <Pressable accessibilityRole="button" onPress={onRetry} style={styles.button}>
          <Text style={styles.text}>다시 시도</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 8, alignItems: "flex-start" },
  text: { color: colors.onBackground },
  button: { minHeight: 44, justifyContent: "center" },
});
