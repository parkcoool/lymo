import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { useUserStore } from "@/entities/auth/model/userStore";
import useNewTracksQuery from "@/entities/home/hooks/useNewTracksQuery";
import usePopularTracksQuery from "@/entities/home/hooks/usePopularTracksQuery";
import { sampleId } from "@/entities/library/openEntry";
import { sampleTrack } from "@/features/player/sample";
import { albumPalette } from "@/shared/components/Artwork";
import Glyph from "@/shared/components/Glyph";
import TrackRow from "@/shared/components/TrackRow";
import { Sleeve } from "@/shared/components/Vinyl";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";
import usePlayerQueriesEnabled from "@/shared/hooks/usePlayerQueriesEnabled";

const read = (trackId: string) => {
  if (trackId === sampleId) router.push("/sample");
  else router.push({ pathname: "/player", params: { trackId } });
};

export default function Discovery() {
  const { width, fontScale } = useWindowDimensions();
  const active = usePlayerQueriesEnabled();
  const { user } = useUserStore();
  const { data: songs } = useNewTracksQuery(active && !!user);
  const popular = usePopularTracksQuery(active && !!user);
  const [offset, setOffset] = useState(0);
  const pool = songs?.length ? songs : popular.data;
  const choice = pool?.length ? pool[(new Date().getDate() + offset) % pool.length] : { ...sampleTrack.data, id: sampleId };
  const sample = choice.id === sampleId;
  const [, shade, ink] = sample ? ["", "#865683", "#452D45"] : albumPalette(choice.title);
  const compact = width / fontScale < 360;
  const size = Math.min(width * (compact ? 0.19 : 0.29), 156);
  return (
    <View>
      <View style={styles.heading}>
        <Text accessibilityRole="header" style={styles.title}>{sample ? "해석 미리 보기" : "오늘의 발견"}</Text>
        {!!pool && pool.length > 1 && <Pressable accessibilityRole="button" accessibilityLabel="다른 곡 추천"
          style={styles.next} onPress={() => setOffset(previous => previous + 1)}>
          <Glyph name="sync" size={16} color={colors.onBackgroundSubtle} />
          <Text style={styles.nextText}>다른 곡</Text>
        </Pressable>}
      </View>
      <Pressable key={choice.id} accessibilityRole="button" accessibilityLabel={"해석 읽기, " + choice.title + ", " + choice.artists.join(", ")}
        onPress={() => read(choice.id)} style={({ pressed }) => [styles.feature, pressed && styles.pressed]}>
        <LinearGradient colors={["#1D1C21", ink, shade]} locations={[0, 0.6, 1]} start={[0, 0.6]} end={[1, 0]}
          style={StyleSheet.absoluteFill} />
        <View style={styles.meta}>
          <Text style={styles.song} numberOfLines={2}>{choice.title}</Text>
          <Text style={styles.artist} numberOfLines={1}>{choice.artists.join(", ")}</Text>
          <View style={styles.read}>
            <Text style={styles.action}>해석 읽기</Text>
            <Glyph name="arrow" size={16} />
          </View>
        </View>
        <View style={[styles.sleeve, { marginRight: -size * 0.22 }]}>
          <Sleeve size={size} title={choice.title} uri={choice.albumArt} sample={sample} />
        </View>
      </Pressable>
      {!!popular.data?.length && <>
        <Text accessibilityRole="header" style={[styles.title, styles.popular]}>지금 인기 있는 곡</Text>
        {popular.data.slice(0, 8).map((item, index) => <TrackRow key={item.id} rank={index + 1} {...item}
          onPress={() => read(item.id)} />)}
      </>}
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { marginTop: 8, minHeight: 47, flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center",
    justifyContent: "space-between", marginBottom: 4 },
  next: { minHeight: 45, alignItems: "center", flexDirection: "row", gap: 6 },
  nextText: { fontFamily: face.medium, color: colors.onBackgroundSubtle, fontSize: 14, letterSpacing: -0.3 },
  title: { fontFamily: face.bold, color: colors.onBackground, fontSize: 21, letterSpacing: -0.7, lineHeight: 28 },
  feature: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 21, paddingLeft: 20,
    borderRadius: 18, overflow: "hidden", minHeight: 160 },
  sleeve: { transform: [{ rotate: "9deg" }] },
  meta: { flex: 1, gap: 5 },
  song: { fontSize: 23, lineHeight: 29, letterSpacing: -0.7, fontFamily: face.bold, color: colors.white },
  artist: { fontSize: 15, lineHeight: 21, color: "#FFFFFFC9", fontFamily: face.regular, letterSpacing: -0.3 },
  read: { flexDirection: "row", alignItems: "center", gap: 7, marginTop: 13 },
  action: { fontFamily: face.medium, color: colors.onBackground, fontSize: 14, letterSpacing: -0.3 },
  popular: { marginTop: 30, marginBottom: 9 },
  pressed: { opacity: 0.68 },
});
