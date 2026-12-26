import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { router, Stack } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { colors } from "@/shared/constants/colors";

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
                <MaterialIcons name="arrow-back" size={23} color={colors.white} />
              </Pressable>
              <Text accessibilityRole="header" style={styles.title}>{options.title}</Text>
            </View>
          </SafeAreaView>
        ),
      }}>
        <Stack.Screen name="index" options={{ title: "설정" }} />
        <Stack.Screen name="insight" options={{ title: "인사이트 알림" }} />
      </Stack>
    </>
  );
}

const styles = StyleSheet.create({
  area: { backgroundColor: colors.background },
  row: { flexDirection: "row", alignItems: "center", minHeight: 58, paddingHorizontal: 6 },
  back: { minHeight: 48, width: 48, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, fontSize: 22, fontWeight: "800", paddingHorizontal: 8, color: colors.onBackground },
});
