import { StyleSheet, Text, View } from "react-native";

import Logo from "@/shared/components/Logo";
import { colors } from "@/shared/constants/colors";

// A static example keeps consent readable without starting a background timer.
export default function InsightPreview() {
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <View style={styles.logo}><Logo fill={colors.accent} /></View>
        <Text style={styles.name}>Lymo · 알림 예시</Text>
      </View>
      <Text style={styles.title}>달빛 산책</Text>
      <Text style={styles.body}>마지막 걱정을 강물에 빌려줘요. 오늘만큼은 마음을 잠시 내려놓고 싶었나 봐요.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 17, borderRadius: 20, gap: 4, backgroundColor: colors.elevated, marginVertical: 12 },
  row: { flexDirection: "row", gap: 6, alignItems: "center", paddingBottom: 5 },
  logo: { height: 17, width: 17 },
  name: { color: colors.accent, fontWeight: "600", fontSize: 13 },
  title: { fontSize: 16, fontWeight: "700", color: colors.white },
  body: { fontSize: 14, lineHeight: 21, color: colors.onSurfaceSubtle },
});
