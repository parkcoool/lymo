import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";

import { requestMediaAccess } from "@/entities/deviceMedia/requestMediaAccess";
import { colors } from "@/shared/constants/colors";

export default function NotificationAccessRequired() {
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel="해석 미리 보기" accessibilityHint="달빛 산책 예시 곡 열기"
      style={({ pressed }) => [styles.hero, pressed && styles.pressed]} onPress={() => router.push("/sample")}>
      <View style={styles.art}>
        <Image source={require("../../../../../assets/sample-moon.jpg")} style={styles.image} accessible={false} />
        <LinearGradient colors={["#0B0F2E", "#0B0F2E00"]} style={StyleSheet.absoluteFill}
          start={[0, 0.5]} end={[0.26, 0.5]} />
      </View>
      <LinearGradient style={StyleSheet.absoluteFill} colors={["#0A0D2A", "#0A0D2AE0", "#0A0D2A00"]}
        start={[0, 0.5]} end={[0.81, 0.5]} />
      <LinearGradient style={StyleSheet.absoluteFill} colors={["#0E153600", "#111632EE"]} start={[0, 0.38]} end={[0, 1.1]} />
      <View style={styles.sample}>
        <MaterialIcons name="graphic-eq" size={18} color={colors.accent} />
        <Text style={styles.eyebrow}>예시 곡 · 달빛 산책</Text>
      </View>
      <Text style={styles.lyric}>The moon walks{"\n"}home with me</Text>
      <Text style={styles.translation}>달이 나와 함께 집으로 걸어가</Text>
      <View style={styles.button}>
        <Text style={styles.buttonText}>해석 미리 보기</Text>
        <MaterialIcons name="arrow-forward" color={colors.accentInk} size={18} />
      </View>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel="재생 중인 음악 연결하기" onPress={requestMediaAccess}
      style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
      <View style={styles.icon}>
        <MaterialIcons name="headphones" size={23} color={colors.accent} />
      </View>
      <View style={styles.body}>
        <Text style={styles.connect}>재생 중인 음악 연결하기</Text>
        <Text style={styles.subtitle}>노래에 맞춰 가사와 해석을 보여 드려요.</Text>
      </View>
      <MaterialIcons name="chevron-right" size={23} color={colors.onSurfaceSubtle} />
    </Pressable>
  </>;
}

const styles = StyleSheet.create({
  hero: { overflow: "hidden", borderRadius: 24, backgroundColor: "#0B0F2E", padding: 22, paddingBottom: 21 },
  art: { position: "absolute", height: "131%", aspectRatio: 1, top: 0, right: "-16%" },
  image: { width: "100%", height: "100%" },
  sample: { flexDirection: "row", alignItems: "center", gap: 5 },
  eyebrow: { fontSize: 13, fontWeight: "700", color: colors.accent },
  lyric: { fontSize: 27, fontWeight: "800", lineHeight: 32, letterSpacing: -0.55, marginTop: 24, color: colors.white },
  translation: { fontSize: 16, lineHeight: 24, color: "#E2E2F4", fontWeight: "500", marginTop: 5 },
  button: { flexDirection: "row", gap: 6, alignItems: "center", alignSelf: "flex-start", backgroundColor: colors.accent,
    minHeight: 45, paddingHorizontal: 17, marginTop: 24, borderRadius: 26 },
  buttonText: { color: colors.accentInk, fontSize: 15, fontWeight: "700" },
  link: { flexDirection: "row", alignItems: "center", backgroundColor: colors.surface, padding: 13, gap: 12, borderRadius: 17 },
  icon: { width: 42, height: 42, borderRadius: 14, backgroundColor: colors.primaryBackground, justifyContent: "center", alignItems: "center" },
  body: { flex: 1, gap: 3 },
  connect: { color: colors.onSurface, fontWeight: "700", fontSize: 16, letterSpacing: -0.3 },
  subtitle: { color: colors.onSurfaceSubtle, fontSize: 13, lineHeight: 19 },
  pressed: { opacity: 0.67 },
});
