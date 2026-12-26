import { LinearGradient } from "expo-linear-gradient";
import { useReducer, useState } from "react";
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";

import { openEntry, sampleId } from "@/entities/library/openEntry";
import { answerCard, startRound } from "@/entities/library/review";
import type { Clip } from "@/entities/library/shelf";
import Artwork, { albumPalette } from "@/shared/components/Artwork";
import Glyph from "@/shared/components/Glyph";
import Sheet from "@/shared/components/Sheet";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

const enter = FadeIn.duration(155);

function Action({ label, onPress, secondary = false }: { label: string; onPress: () => void; secondary?: boolean }) {
  return <Pressable accessibilityRole="button" onPress={onPress}
    style={({ pressed }) => [styles.button, secondary && styles.secondary, pressed && styles.pressed]}>
    <Text style={[styles.action, secondary && styles.light]}>{label}</Text>
  </Pressable>;
}

function PracticeSession({ cards, close }: { cards: readonly Clip[]; close: () => void }) {
  const [{ cards: current, index, again, revealed }, answer] = useReducer(answerCard, cards, startRound);
  const clip = current[index];
  const { width, height, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < 300;
  const size = Math.min(width - 42, 618);
  const done = !clip;
  const ratio = (index + Number(revealed)) / current.length;
  const word = current[0].kind === "word";
  const sample = clip?.trackId === sampleId;
  const tint = sample ? "#553448" : clip && albumPalette(clip.title)[2];
  const latin = clip && /^[\p{Script=Latin}\s\p{P}\p{N}]+$/u.test(clip.text);
  const locate = () => {
    close();
    openEntry(clip);
  };
  const label = word ? "뜻 보기" : "번역 보기";
  return <Sheet title={word ? "표현 복습" : "가사 복습"} onClose={close} tall>
    <ScrollView key={index} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
      <View style={styles.progress}>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${ratio * 100}%` }]} />
        </View>
        <Text accessibilityLiveRegion="polite" style={styles.count}>
          {Math.min(index + 1, current.length)} / {current.length}
        </Text>
      </View>
      {done ? <Animated.View entering={enter} style={styles.summary}>
        <View style={styles.stamp}>
          <Glyph name={again.length ? "sync" : "check"} size={40} color={colors.accent} weight={1.7} />
        </View>
        <Text style={styles.result} accessibilityRole="header" textBreakStrategy="balanced">
          {again.length ? "한 번 더 볼 카드가 " + again.length + "장 있어요" : "모두 기억했어요"}
        </Text>
        <Text style={styles.note}>카드 {current.length}장 중 {current.length - again.length}장을 기억했어요.</Text>
      </Animated.View> :
        <Animated.View entering={enter} style={[styles.card, { minHeight: Math.min(355, height * 0.43) }]}>
          <View pointerEvents="none" style={styles.art}>
            <Artwork title={clip.title} uri={clip.albumArt} sample={sample} size={size} radius={0} />
          </View>
          <LinearGradient colors={["#13131B59", "#17151CD9", tint, "#191820"]}
            locations={[0, 0.28, 0.74, 1]} style={StyleSheet.absoluteFill} />
          <View style={styles.song}>
            <Artwork size={38} radius={6} title={clip.title} uri={clip.albumArt} sample={sample} />
            <View style={styles.info}>
              <Text style={styles.title} numberOfLines={1}>{clip.title}</Text>
              <Text style={styles.artist} numberOfLines={1}>{clip.artists.join(", ")}</Text>
            </View>
            <Pressable accessibilityLabel="가사에서 이 줄 보기" accessibilityRole="button" onPress={locate} style={styles.open}>
              <Glyph name="upRight" size={21} />
            </Pressable>
          </View>
          <View style={styles.body}>
            <Text accessibilityLiveRegion="polite" style={[styles.text, latin && (word ? styles.word : styles.serif)]}
              textBreakStrategy="balanced">{clip.text}</Text>
            {revealed ? <Animated.Text entering={enter} accessibilityLiveRegion="polite"
              style={styles.meaning} textBreakStrategy="balanced">{clip.meaning}</Animated.Text> :
              <View style={styles.rule} />}
          </View>
          <Text style={styles.line}>{clip.line + 1}번째 줄</Text>
        </Animated.View>}
      <View style={[styles.buttons, stacked && styles.stacked]}>
        {done ? <>
          <Action label="마치기" secondary onPress={close} />
          <Action label={again.length ? again.length + "장 다시 보기" : "처음부터 다시"} onPress={() => answer("repeat")} />
        </> : revealed ? <>
          <Action label="한 번 더" secondary onPress={() => answer("again")} />
          <Action label="기억나요" onPress={() => answer("remembered")} />
        </> : <Action label={label} onPress={() => answer("show")} />}
      </View>
    </ScrollView>
  </Sheet>;
}

export default function Practice({ cards }: { cards: Clip[] }) {
  const [round, setRound] = useState<Clip[]>();
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel="카드로 복습"
      onPress={() => { Keyboard.dismiss(); setRound(cards); }}
      style={({ pressed }) => [styles.start, pressed && styles.pressed]}>
      <Glyph name="book" size={18} color={colors.accent} />
      <Text style={styles.startLabel}>카드로 복습</Text>
      <Text style={styles.badge}>{cards.length}</Text>
    </Pressable>
    {round && <PracticeSession cards={round} close={() => setRound(undefined)} />}
  </>;
}

const styles = StyleSheet.create({
  start: { flexDirection: "row", alignItems: "center", minHeight: 48, gap: 6, paddingRight: 9 },
  startLabel: { fontSize: 15, fontFamily: face.medium, letterSpacing: -0.42, color: colors.accent },
  badge: { color: colors.onBackgroundSubtle, fontFamily: face.medium, fontSize: 13 },
  scroll: { flexGrow: 1, paddingHorizontal: 21, paddingBottom: 11 },
  progress: { flexDirection: "row", gap: 17, alignItems: "center", marginTop: 2, marginBottom: 15 },
  track: { flex: 1, backgroundColor: "#38383E", height: 4, borderRadius: 3 },
  fill: { backgroundColor: colors.accent, height: 4, borderRadius: 3 },
  count: { color: colors.onSurfaceSubtle, fontFamily: face.medium, fontSize: 14, fontVariant: ["tabular-nums"] },
  card: { flexGrow: 1, padding: 20, borderRadius: 20, overflow: "hidden", backgroundColor: colors.elevated },
  art: { position: "absolute", top: -24, right: 0, opacity: 0.64 },
  song: { flexDirection: "row", alignItems: "center", gap: 11 },
  info: { flex: 1, gap: 3 },
  title: { color: colors.white, fontSize: 16, fontFamily: face.bold, letterSpacing: -0.5 },
  artist: { color: "#E1DBDC", fontSize: 13, fontFamily: face.regular },
  open: { alignItems: "center", justifyContent: "center", width: 48, minHeight: 48, marginRight: -9 },
  body: { flexGrow: 1, alignItems: "center", justifyContent: "center", paddingVertical: 30 },
  text: { fontSize: 27, lineHeight: 37, color: "#FFF8F0", letterSpacing: -0.54, textAlign: "center", fontFamily: face.bold },
  word: { fontSize: 54, lineHeight: 67, paddingHorizontal: 6, fontFamily: face.italic },
  serif: { fontSize: 37, lineHeight: 44, fontFamily: face.serif },
  rule: { width: 31, height: 2, marginTop: 21, backgroundColor: "#F3B69B", borderRadius: 2 },
  meaning: { marginTop: 17, textAlign: "center", fontSize: 19, lineHeight: 29,
    color: "#FFE2D0", letterSpacing: -0.5, fontFamily: face.medium },
  line: { fontFamily: face.medium, fontSize: 13, color: colors.onSurfaceSubtle, textAlign: "center" },
  summary: { flexGrow: 1, alignItems: "center", justifyContent: "center", gap: 11, paddingVertical: 26 },
  stamp: { width: 80, height: 80, borderRadius: 40, backgroundColor: colors.primaryBackground,
    alignItems: "center", justifyContent: "center", marginBottom: 12 },
  result: { fontSize: 24, lineHeight: 34, fontFamily: face.bold, letterSpacing: -0.7,
    color: colors.white, textAlign: "center" },
  note: { color: colors.onSurfaceSubtle, fontSize: 16, textAlign: "center", fontFamily: face.regular, lineHeight: 24 },
  buttons: { flexDirection: "row", alignItems: "stretch", marginTop: 18, gap: 10 },
  stacked: { flexDirection: "column" },
  button: { flexGrow: 1, flexShrink: 1, minHeight: 54, paddingVertical: 13, paddingHorizontal: 14,
    borderRadius: 29, justifyContent: "center", alignItems: "center", backgroundColor: colors.accent },
  secondary: { backgroundColor: "#333338" },
  action: { color: colors.accentInk, fontSize: 16, fontFamily: face.bold, letterSpacing: -0.35, textAlign: "center" },
  light: { color: colors.white },
  pressed: { opacity: 0.62 },
});
