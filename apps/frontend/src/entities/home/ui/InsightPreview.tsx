import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, Text, View } from "react-native";

import Artwork from "@/shared/components/Artwork";
import Glyph from "@/shared/components/Glyph";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

// Static sample. No background request or playback timer is used here.
export default function InsightPreview() {
  return (
    <LinearGradient colors={["#393038", "#242328"]} start={[0, 0]} end={[0.9, 0.7]} style={styles.card}>
      <View style={styles.row}>
        <Glyph name="bell" size={15} color={colors.accent} />
        <Text style={styles.name}>Lymo · 알림 예시</Text>
      </View>
      <View style={styles.preview}>
        <View style={styles.content}>
          <Text style={styles.title}>달빛 산책</Text>
          <Text style={styles.body}>강물에 걱정을 빌려준다면, 언제쯤 돌려받고 싶을까요?</Text>
        </View>
        <Artwork title="달빛 산책" sample size={54} radius={9} />
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  card: { paddingHorizontal: 17, paddingVertical: 16, borderRadius: 17, gap: 9, marginVertical: 12 },
  row: { flexDirection: "row", gap: 6, alignItems: "center" },
  name: { color: colors.accent, fontFamily: face.medium, fontSize: 13, letterSpacing: -0.24 },
  preview: { flexDirection: "row", gap: 14, alignItems: "center" },
  content: { flex: 1, gap: 3 },
  title: { fontSize: 16, fontFamily: face.bold, color: colors.white, letterSpacing: -0.4 },
  body: { fontSize: 14, lineHeight: 21, color: "#DAD5D6", fontFamily: face.regular, letterSpacing: -0.26 },
});
