import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { useUserStore } from "@/entities/auth/model/userStore";
import usePopularTracksQuery from "@/entities/home/hooks/usePopularTracksQuery";
import TrackRow from "@/shared/components/TrackRow";
import { colors } from "@/shared/constants/colors";
import usePlayerQueriesEnabled from "@/shared/hooks/usePlayerQueriesEnabled";

import TrackListStatus from "../TrackListStatus";

const rows = 4;

export default function PopularTracksSection() {
  const { user, authError, retryAuth } = useUserStore();
  const active = usePlayerQueriesEnabled();
  const { data, isError, refetch } = usePopularTracksQuery(!!user && active);
  const [page, setPage] = useState(0);
  const { width } = useWindowDimensions();
  const pages = Math.ceil((data?.length ?? 0) / rows);
  const content = () => {
    if (!user && authError) return <TrackListStatus message="로그인에 실패했어요." onRetry={retryAuth} />;
    if (isError && !data?.length) return <TrackListStatus message="인기 곡을 불러오지 못했어요." onRetry={() => void refetch()} />;
    if (!user || !data) return <TrackListStatus />;
    if (!data.length) return <TrackListStatus message="아직 등록된 곡이 없어요." />;
    return <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}
      onMomentumScrollEnd={event => setPage(Math.round(event.nativeEvent.contentOffset.x / width))}>
      {Array.from({ length: pages }, (_, index) =>
        <View key={index} style={[styles.group, { width }]}>
          {data.slice(index * rows, index * rows + rows).map(track =>
            <TrackRow key={track.id} {...track} onPress={() => router.push({
              pathname: "/player", params: { trackId: track.id },
            })} />)}
        </View>)}
    </ScrollView>;
  };
  return <View style={styles.section}>
    <View style={styles.header}>
      <Text accessibilityRole="header" style={styles.heading}>인기 곡</Text>
      {pages > 1 && <View style={styles.pages}>
        <Text style={styles.count}>{Math.min(pages, page + 1)} / {pages}</Text>
        <MaterialIcons name="swipe" size={17} color={colors.onBackgroundSubtle} />
      </View>}
    </View>
    {content()}
  </View>;
}

const styles = StyleSheet.create({
  section: { marginTop: 26 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, marginBottom: 5 },
  heading: { fontSize: 21, fontWeight: "800", letterSpacing: -0.5, color: colors.onBackground },
  pages: { flexDirection: "row", alignItems: "center", gap: 8 },
  count: { fontSize: 13, fontWeight: "600", color: colors.onBackgroundSubtle },
  group: { paddingHorizontal: 20 },
});
