import { LinearGradient } from "expo-linear-gradient";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { openEntry, sampleId } from "@/entities/library/openEntry";
import type { Clip } from "@/entities/library/shelf";
import Artwork, { albumPalette } from "@/shared/components/Artwork";
import Glyph from "@/shared/components/Glyph";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

export default function ReadingCard({ clip, remove }: { clip: Clip; remove: () => void }) {
  const sample = clip.trackId === sampleId;
  const tint = sample ? "#755F82" : albumPalette(clip.title)[1];
  const word = clip.kind === "word";
  const latin = /^[\p{Script=Latin}\s\p{P}\p{N}]+$/u.test(clip.text);
  return (
    <View style={styles.card}>
      <View pointerEvents="none" style={styles.backdrop}>
        <Artwork title={clip.title} uri={clip.albumArt} size={238} sample={sample} radius={0} />
      </View>
      <LinearGradient colors={["#1C1B20", "#1C1B20E8", "#16141865"]} start={[0.08, 0.5]} end={[1, 0.5]}
        style={StyleSheet.absoluteFill} />
      <LinearGradient colors={[tint + "14", "#1C1B2000", "#1C1B20C9"]} style={StyleSheet.absoluteFill} />
      <Pressable accessibilityRole="button" accessibilityHint="노래에서 이 줄로 이동해요" onPress={() => openEntry(clip)}
        style={({ pressed }) => [styles.excerpt, pressed && styles.pressed]}>
        <View style={styles.label}>
          <Glyph name={word ? "text" : "wave"} size={17} color={colors.accent} weight={2} />
          <Text style={styles.detail} numberOfLines={1}>{clip.line + 1}번째 줄</Text>
        </View>
        <Text style={[styles.original, latin && (word ? styles.word : styles.serif)]}>{clip.text}</Text>
        {!!clip.meaning && <Text style={styles.translation}>{clip.meaning}</Text>}
        <View style={styles.source}>
          <Artwork title={clip.title} uri={clip.albumArt} size={30} radius={5} sample={sample} />
          <Text style={styles.name} numberOfLines={2}>{clip.title}  ·  {clip.artists.join(", ")}</Text>
          <Glyph name="upRight" size={16} color={colors.onSurfaceSubtle} />
        </View>
      </Pressable>
      <Pressable accessibilityLabel={clip.text + " 저장 취소"} accessibilityRole="button" style={styles.remove} onPress={remove}>
        <Glyph name="bookmark" solid size={21} color={colors.accent} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: 19, overflow: "hidden", marginBottom: 15 },
  backdrop: { position: "absolute", top: 0, right: 0, opacity: 0.44 },
  excerpt: { paddingTop: 20, paddingHorizontal: 20, paddingBottom: 19 },
  pressed: { opacity: 0.64 },
  label: { flexDirection: "row", alignItems: "center", gap: 7, paddingRight: 40, marginBottom: 14 },
  detail: { fontSize: 13, color: colors.accent, fontFamily: face.medium, letterSpacing: -0.28 },
  remove: { position: "absolute", top: 3, right: 4, width: 50, height: 50, alignItems: "center", justifyContent: "center" },
  original: { color: "#FFF9F2", fontFamily: face.bold, fontSize: 21, lineHeight: 30, letterSpacing: -0.5 },
  serif: { fontFamily: face.serif, fontSize: 30, lineHeight: 36, letterSpacing: -0.3, paddingRight: 5 },
  word: { fontFamily: face.italic, fontSize: 38, lineHeight: 44, letterSpacing: -0.3, paddingRight: 10 },
  translation: { color: "#DED9D6", fontFamily: face.regular, fontSize: 16, lineHeight: 23,
    marginTop: 6, letterSpacing: -0.35 },
  source: { flexDirection: "row", alignItems: "center", gap: 9, marginTop: 24 },
  name: { flex: 1, fontSize: 14, fontFamily: face.medium, color: "#CDC9C9", letterSpacing: -0.35, lineHeight: 20 },
});
