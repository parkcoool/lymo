import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { openEntry } from "@/entities/library/openEntry";
import type { Visit } from "@/entities/library/shelf";
import Artwork, { albumPalette } from "@/shared/components/Artwork";
import Glyph from "@/shared/components/Glyph";
import ScreenTitle from "@/shared/components/ScreenTitle";
import { Sleeve } from "@/shared/components/Vinyl";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

export default function ContinueSong({ visit }: { visit: Visit }) {
  const { top } = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const size = Math.round(Math.min(width * 0.395, height * 0.204, 220));
  const [, hue, shade] = albumPalette(visit.title);
  const numbered = visit.line !== undefined;
  const heading = visit.pending ? "해석 확인" : "이어서 보기";
  const latin = /^[\u0020-\u007E\u00C0-\u024F]+$/u.test(visit.title);
  const marker = numbered ? String((visit.line ?? 0) + 1).padStart(2, "0") : "Intro";
  const detail = numbered ? "번째 줄" : "처음부터";
  const open = () => openEntry(visit);
  return <View style={{ paddingTop: top, overflow: "hidden" }}>
    <LinearGradient colors={[hue + "98", shade + "AB", colors.background]} start={[0.98, 0.03]} end={[0.44, 0.8]}
      style={StyleSheet.absoluteFill} />
    <LinearGradient colors={["#0E0E10E8", "#0E0E1000"]} start={[0.08, 0.19]} end={[0.95, 0.26]}
      style={StyleSheet.absoluteFill} />
    <ScreenTitle />
    <Pressable accessibilityRole="button" accessibilityLabel={heading + ", " + visit.title}
      accessibilityHint={[visit.artists.join(", "), numbered ? marker + detail : detail].join(", ")}
      onPress={open} style={({ pressed }) => [styles.content, pressed && styles.pressed]}>
      <View style={[styles.top, { minHeight: size + 44 }]}>
        <View pointerEvents="none" style={[styles.art, { left: Math.min((width - 45) * 0.485, width - size * 1.42 - 32) }]}>
          <Sleeve size={size} title={visit.title} uri={visit.albumArt} />
        </View>
        <View style={styles.eyebrow}>
          <Glyph name="clock" size={16} color={colors.accent} weight={2} />
          <Text style={styles.kicker} maxFontSizeMultiplier={1.5}>최근 감상</Text>
        </View>
        <Text style={[styles.marker, { fontSize: Math.min(size * (numbered ? 0.51 : 0.43), 92) }]}
          allowFontScaling={false}>{marker}</Text>
        <Text style={styles.note} maxFontSizeMultiplier={1.45}>{detail}</Text>
      </View>
      <Text style={[styles.title, latin && styles.latin]} numberOfLines={2}>{visit.title}</Text>
      <Text style={styles.artists} numberOfLines={2}>{visit.artists.join(", ")}  ·  {visit.language === "ko" ? "한국어" : "영어"} 해석</Text>
    </Pressable>
    <View style={styles.buttons}>
      <Pressable accessible={false} importantForAccessibility="no-hide-descendants" onPress={open}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
        <Text style={styles.buttonLabel}>{heading}</Text>
        <Glyph name="arrow" color="#1B1716" size={17} weight={2.2} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="해석 미리 보기" accessibilityHint="달빛 산책 무음 예시 열기"
        style={({ pressed }) => [styles.preview, pressed && styles.pressed]} onPress={() => router.push("/sample")}>
        <Artwork title="달빛 산책" sample size={28} radius={14} />
        <Text style={styles.previewText}>{width - 48 > 274 * fontScale ? "예시 곡 보기" : "예시 곡"}</Text>
      </Pressable>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 23 },
  top: { justifyContent: "center", marginBottom: 5 },
  art: { position: "absolute", transform: [{ rotate: "9deg" }] },
  eyebrow: { flexDirection: "row", gap: 6, alignItems: "center" },
  kicker: { color: colors.accent, fontFamily: face.medium, fontSize: 14, letterSpacing: -0.3 },
  marker: { fontFamily: face.serif, color: "#FFF7EA", includeFontPadding: false, letterSpacing: -2, marginTop: -2 },
  note: { fontFamily: face.medium, color: "#D6D0CE", marginTop: -3, fontSize: 14, letterSpacing: -0.3 },
  title: { fontFamily: face.bold, color: colors.onBackground, fontSize: 30, lineHeight: 39, letterSpacing: -1 },
  latin: { fontFamily: face.serif, color: "#FFF7EA", fontSize: 42, lineHeight: 48, letterSpacing: -0.75 },
  artists: { fontFamily: face.regular, fontSize: 15, color: colors.onBackgroundSubtle, lineHeight: 22, marginTop: 4 },
  buttons: { marginTop: 20, paddingHorizontal: 23, flexDirection: "row", alignItems: "center", gap: 18, flexWrap: "wrap", marginBottom: 16 },
  button: { flexDirection: "row", gap: 12, alignItems: "center", justifyContent: "center",
    paddingVertical: 11, minHeight: 48, borderRadius: 28, paddingHorizontal: 20, backgroundColor: "#FFF9F0" },
  buttonLabel: { flexShrink: 1, color: "#191617", fontFamily: face.bold, fontSize: 15, letterSpacing: -0.35 },
  preview: { flexDirection: "row", alignItems: "center", minHeight: 48, gap: 8, paddingRight: 6 },
  previewText: { fontFamily: face.medium, fontSize: 14, letterSpacing: -0.35, color: colors.onSurface },
  pressed: { opacity: 0.68 },
});
