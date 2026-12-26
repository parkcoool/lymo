import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { requestMediaAccess } from "@/entities/deviceMedia/requestMediaAccess";
import { useShelf } from "@/entities/library/ShelfProvider";
import { moonArt } from "@/shared/components/Artwork";
import Glyph from "@/shared/components/Glyph";
import ScreenTitle from "@/shared/components/ScreenTitle";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

import ContinueSong from "./ContinueSong";

function Sample() {
  const { width, height, fontScale } = useWindowDimensions();
  const { top } = useSafeAreaInsets();
  const compact = height < 660 && fontScale > 1.1;
  const space = compact ? Math.max(36, height * 0.085) : Math.max(65, Math.min(width * 0.27, height * 0.15, 186));
  // The sample's two display lines are part of the cover composition.
  // Scale them to the available width. The reading view uses the user's size.
  const headline = Math.max(26, Math.floor(Math.min(49 * Math.min(1.35, Math.max(1, fontScale)),
    (width - 60) / 5.4, compact ? 41 : 66)));
  const wrap = 223 * fontScale > width - 48;
  const artHeight = Math.max(330, Math.min(width * 1.065, 660));
  return <View>
    <View pointerEvents="none" style={[styles.art, { height: artHeight }]}>
      <Image source={moonArt} style={styles.image} resizeMode="cover" fadeDuration={0} />
      <LinearGradient colors={["#09090D92", "#09090D04", "#0C0C1000", "#0E0E10A0", colors.background]}
        locations={[0, 0.22, 0.47, 0.82, 1]} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={["#080A10A0", "#080A103A", "#080A1000"]} start={[0, 0.5]} end={[1, 0.5]}
        style={StyleSheet.absoluteFill} />
      <LinearGradient colors={["#0E0E1000", colors.background]} start={[0.5, 0.72]} end={[0.5, 1]} style={StyleSheet.absoluteFill} />
    </View>
    <View style={{ paddingTop: top }}>
      <ScreenTitle />
      <Pressable accessibilityRole="button" accessibilityLabel="해석 미리 보기" accessibilityHint="달빛 산책 무음 예시 열기"
        onPress={() => router.push("/sample")} style={({ pressed }) => [styles.story, { paddingTop: space }, pressed && styles.pressed]}>
        <View style={styles.eyebrow}>
          <Glyph name="wave" size={19} weight={2.3} color={colors.accent} />
          <Text style={styles.kicker}>달빛 산책</Text>
          <View style={styles.sep} />
          <Text style={styles.kicker}>예시 곡</Text>
        </View>
        <View style={styles.quote}>
          <Text style={[styles.first, { fontSize: headline, lineHeight: headline + 6 }]} allowFontScaling={false}>The moon walks</Text>
          <Text style={[styles.second, { fontSize: headline + 1, lineHeight: headline + 7 }]} allowFontScaling={false}>home with me</Text>
        </View>
        <Text style={styles.translation}>{wrap ? "달이 나와 함께\n집으로 걸어가" : "달이 나와 함께 집으로 걸어가"}</Text>
        <View style={styles.button}>
          <Text style={styles.buttonLabel}>해석 미리 보기</Text>
          <Glyph name="arrow" color="#1B1716" size={17} weight={2.2} />
        </View>
      </Pressable>
    </View>
  </View>;
}

export default function TrySong({ listening }: { listening?: boolean }) {
  const { width, fontScale } = useWindowDimensions();
  const { shelf } = useShelf();
  const latest = shelf.visits[0];
  return <View>
      {latest ? <ContinueSong visit={latest} /> : <Sample />}
      {listening ? <View style={styles.connection}>
        <View style={styles.icon}><Glyph name="wave" color={colors.accent} size={21} /></View>
        <View style={styles.note}>
          <Text style={styles.connect}>음악을 기다리고 있어요</Text>
          <Text style={styles.sub}>음악 앱에서 노래를 재생한 뒤 돌아오세요.</Text>
        </View>
      </View> :
      <Pressable accessibilityRole="button" accessibilityLabel="재생 중인 음악 연결하기" onPress={requestMediaAccess}
        style={({ pressed }) => [styles.connection, pressed && styles.pressed]}>
        <View style={styles.icon}><Glyph name="headphones" color={colors.accent} size={22} /></View>
        <View style={styles.note}>
          <Text style={styles.connect}>{width < 116 + 149 * fontScale ? "음악 연결하기" : "듣고 있는 음악 연결하기"}</Text>
          <Text style={styles.sub}>재생에 맞춰 가사와 번역을 함께 봐요.</Text>
        </View>
        <Glyph name="next" color={colors.onBackgroundSubtle} size={19} />
      </Pressable>}
  </View>;
}

const styles = StyleSheet.create({
  art: { position: "absolute", left: 0, right: 0, top: 0, overflow: "hidden" },
  image: { width: "100%", height: "100%" },
  story: { paddingHorizontal: 24, paddingBottom: 20, alignItems: "flex-start" },
  eyebrow: { flexWrap: "wrap", flexDirection: "row", alignItems: "center", gap: 7, marginBottom: 9 },
  kicker: { color: "#FFF6EE", fontFamily: face.medium, fontSize: 14, letterSpacing: -0.25 },
  sep: { width: 3, height: 3, borderRadius: 2, backgroundColor: "#FCE8D9AA" },
  quote: { paddingRight: 12 },
  first: { color: "#FFFAEF", textShadowColor: "#0C060460", textShadowRadius: 8, fontFamily: face.serif, includeFontPadding: false, letterSpacing: -1.3 },
  second: { color: "#FFFAEF", textShadowColor: "#0C060450", textShadowRadius: 8, fontFamily: face.italic, includeFontPadding: false,
    marginTop: -7, letterSpacing: -1, paddingRight: 10 },
  translation: { color: "#E8E4E4", fontFamily: face.regular, fontSize: 17, letterSpacing: -0.35, marginTop: 10, lineHeight: 25 },
  button: { marginTop: 22, flexDirection: "row", gap: 12, alignItems: "center", justifyContent: "center",
    paddingVertical: 11, minHeight: 46, borderRadius: 28, paddingHorizontal: 20, backgroundColor: "#FFF9F0" },
  buttonLabel: { flexShrink: 1, color: "#191617", fontFamily: face.bold, fontSize: 15, letterSpacing: -0.35 },
  connection: { flexDirection: "row", alignItems: "center", gap: 13, marginHorizontal: 22, paddingVertical: 16,
    borderBottomWidth: 0.7, borderBottomColor: "#FFFFFF19" },
  icon: { padding: 11, backgroundColor: colors.surface, borderRadius: 24 },
  note: { flex: 1, gap: 3 },
  connect: { color: colors.onBackground, fontFamily: face.medium, fontSize: 16, letterSpacing: -0.5, lineHeight: 22 },
  sub: { color: colors.onBackgroundSubtle, fontFamily: face.regular, fontSize: 14, lineHeight: 20, letterSpacing: -0.35 },
  pressed: { opacity: 0.66 },
});
