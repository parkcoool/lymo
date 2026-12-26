import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "@/shared/constants/colors";

export default function NoDeviceMedia() {
  return (
    <LinearGradient colors={["#253F40", "#1B252E", "#212331"]} start={[0, 0]} end={[1, 1]} style={styles.panel}>
      <View style={styles.row}>
        <MaterialIcons name="graphic-eq" size={23} color={colors.accent} />
        <Text style={styles.title}>음악 감지 중</Text>
      </View>
      <Text style={styles.body}>음악 앱에서 곡을 재생해 보세요.{"\n"}듣고 있는 곡이 여기에 나타나요.</Text>
      <Pressable accessibilityRole="button" style={styles.button} onPress={() => router.push("/sample")}>
        <Text style={styles.cta}>해석 미리 보기</Text>
        <MaterialIcons name="arrow-forward" size={18} color={colors.accent} />
      </Pressable>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  panel: { padding: 22, paddingBottom: 12, borderRadius: 22, gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 7 },
  title: { color: colors.white, fontSize: 22, fontWeight: "800" },
  body: { color: colors.onSurfaceSubtle, fontSize: 16, lineHeight: 24 },
  button: { flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", minHeight: 46 },
  cta: { fontSize: 15, fontWeight: "700", color: colors.accent },
});
