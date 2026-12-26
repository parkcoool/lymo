import { router, Stack } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import Glyph from "@/shared/components/Glyph";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

export default function SettingLayout() {
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <Stack screenOptions={{
        contentStyle: { backgroundColor: colors.background },
        header: ({ options }) => (
          <SafeAreaView edges={["top", "left", "right"]} style={styles.area}>
            <View style={styles.row}>
              <Pressable accessibilityRole="button" accessibilityLabel="뒤로 가기"
                onPress={() => router.canGoBack() ? router.back() : router.replace("/")} style={styles.back}>
                <Glyph name="back" size={25} color={colors.white} />
              </Pressable>
              <Text accessibilityRole="header" style={styles.title}>{options.title}</Text>
            </View>
          </SafeAreaView>
        ),
      }}>
        <Stack.Screen name="index" options={{ title: "설정" }} />
        <Stack.Screen name="data" options={{ title: "데이터 사용 안내" }} />
        <Stack.Screen name="activity" options={{ title: "내 감상 통계" }} />
        <Stack.Screen name="fonts" options={{ title: "글꼴 라이선스" }} />
        <Stack.Screen name="insight" options={{ title: "인사이트 알림" }} />
      </Stack>
    </>
  );
}

const styles = StyleSheet.create({
  area: { backgroundColor: colors.background },
  row: { flexDirection: "row", alignItems: "center", minHeight: 58, paddingHorizontal: 6 },
  back: { minHeight: 48, width: 48, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, fontSize: 22, fontFamily: face.bold, letterSpacing: -0.7, paddingHorizontal: 5, color: colors.onBackground },
});
