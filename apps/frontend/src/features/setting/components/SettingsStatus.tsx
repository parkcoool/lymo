import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "@/shared/constants/colors";

export default function SettingsStatus({ retry }: { retry?: () => void }) {
  return (
    <View style={styles.wrapper}>
      {retry ? (
        <>
          <Text style={styles.text}>저장된 설정을 불러오지 못했어요.</Text>
          <Pressable accessibilityRole="button" style={styles.button} onPress={retry}>
            <Text style={styles.text}>다시 시도</Text>
          </Pressable>
        </>
      ) : (
        <ActivityIndicator accessibilityLabel="설정 불러오는 중" />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { padding: 16, gap: 8 },
  button: { minHeight: 44, justifyContent: "center" },
  text: { color: colors.onBackground },
});
