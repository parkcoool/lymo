import { router } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { useUserStore } from "@/entities/auth/model/userStore";
import usePopularTracksQuery from "@/entities/home/hooks/usePopularTracksQuery";
import Artwork from "@/shared/components/Artwork";
import Glyph from "@/shared/components/Glyph";
import Sheet from "@/shared/components/Sheet";
import TrackRow from "@/shared/components/TrackRow";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";
import usePlayerQueriesEnabled from "@/shared/hooks/usePlayerQueriesEnabled";

import TrackListStatus from "../TrackListStatus";

export default function PopularTracksSection() {
  const { user, authError, retryAuth } = useUserStore();
  const active = usePlayerQueriesEnabled();
  const { data, isError, refetch } = usePopularTracksQuery(!!user && active);
  const [expanded, setExpanded] = useState(false);
  const { width } = useWindowDimensions();
  const size = Math.round(Math.min(width * 0.382, 215));
  const open = (trackId: string) => {
    setExpanded(false);
    router.push({ pathname: "/player", params: { trackId } });
  };
  const content = () => {
    if (!user && authError) return <TrackListStatus message="Lymo에 연결하지 못했어요. 인터넷 연결을 확인해 주세요." onRetry={retryAuth} />;
    if (isError && !data?.length) return <TrackListStatus message="인기 곡을 불러오지 못했어요." onRetry={() => void refetch()} />;
    if (!user || !data) return <View accessible accessibilityLabel="인기 곡 불러오는 중" accessibilityState={{ busy: true }}
      style={[styles.row, { flexDirection: "row", overflow: "hidden" }]}>
      {[0, 1, 2].map(i => <View key={i} style={{ width: size }}>
        <View style={[styles.placeholder, { height: size, borderRadius: 11 }]} />
        <View style={[styles.placeholder, { width: "70%", height: 16, marginTop: 13 }]} />
        <View style={[styles.placeholder, { width: "44%", height: 12, marginTop: 10 }]} />
      </View>)}
    </View>;
    if (!data.length) return <TrackListStatus message="아직 등록된 곡이 없어요." />;
    return <FlatList horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}
      data={data} keyExtractor={item => item.id} snapToInterval={size + 14} decelerationRate="fast"
      initialNumToRender={5} renderItem={({ item }) => (
        <Pressable accessibilityRole="button" accessibilityLabel={[item.title, ...item.artists].join(", ")}
          onPress={() => open(item.id)} style={({ pressed }) => [{ width: size }, pressed && styles.pressed]}>
          <Artwork title={item.title} uri={item.albumArt} size={size} radius={11} />
          <Text style={styles.name} numberOfLines={1}>{item.title}</Text>
          <Text style={styles.artist} numberOfLines={1}>{item.artists.join(", ")}</Text>
        </Pressable>
      )} />;
  };
  return <View style={styles.section}>
    <View style={styles.header}>
      <Text accessibilityRole="header" style={styles.heading}>인기 곡</Text>
      {!!data?.length && <Pressable accessibilityRole="button" accessibilityLabel="인기 곡 전체 보기"
        style={styles.expand} onPress={() => setExpanded(true)}>
        <Text style={styles.label}>전체 보기</Text>
        <Glyph name="next" size={14} color={colors.onBackgroundSubtle} />
      </Pressable>}
    </View>
    {content()}
    {expanded && <Sheet title="인기 곡" onClose={() => setExpanded(false)} tall>
      <FlatList data={data} contentContainerStyle={styles.list} keyExtractor={item => item.id}
        renderItem={({ item, index }) => <TrackRow {...item} rank={index + 1} onPress={() => open(item.id)} />} />
    </Sheet>}
  </View>;
}

const styles = StyleSheet.create({
  section: { marginTop: 16 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 23,
    minHeight: 46, marginBottom: 6, gap: 10, flexWrap: "wrap" },
  heading: { fontSize: 22, fontFamily: face.bold, letterSpacing: -0.8, color: colors.onBackground },
  expand: { flexDirection: "row", gap: 3, alignItems: "center", paddingLeft: 10, minHeight: 44, marginRight: -3 },
  label: { fontSize: 13, fontFamily: face.medium, letterSpacing: -0.25, color: colors.onBackgroundSubtle },
  placeholder: { backgroundColor: colors.surface, borderRadius: 5 },
  row: { paddingHorizontal: 23, gap: 14 },
  list: { paddingHorizontal: 23, paddingBottom: 12 },
  name: { fontSize: 16, lineHeight: 22, fontFamily: face.medium, color: colors.onBackground,
    letterSpacing: -0.5, marginTop: 10 },
  artist: { fontSize: 14, lineHeight: 20, fontFamily: face.regular, color: colors.onBackgroundSubtle, marginTop: 1,
    letterSpacing: -0.35 },
  pressed: { opacity: 0.66 },
});
