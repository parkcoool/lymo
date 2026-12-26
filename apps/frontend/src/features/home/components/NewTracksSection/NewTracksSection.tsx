import { router } from "expo-router";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";

import { useUserStore } from "@/entities/auth/model/userStore";
import useNewTracksQuery from "@/entities/home/hooks/useNewTracksQuery";
import Artwork from "@/shared/components/Artwork";
import { colors } from "@/shared/constants/colors";
import usePlayerQueriesEnabled from "@/shared/hooks/usePlayerQueriesEnabled";

import TrackListStatus from "../TrackListStatus";

export default function NewTracksSection() {
  const { user } = useUserStore();
  const active = usePlayerQueriesEnabled();
  const { data, isError, refetch } = useNewTracksQuery(!!user && active);
  if (!user || (!data?.length && !isError)) return null;
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.title}>새로 올라온 곡</Text>
      {data?.length ? <FlatList contentContainerStyle={styles.row} horizontal
        data={data} showsHorizontalScrollIndicator={false} keyExtractor={item => item.id}
        renderItem={({ item }) => <Pressable style={({ pressed }) => [styles.card, pressed && styles.pressed]}
          accessibilityRole="button" accessibilityLabel={"새로 올라온 곡, " + item.title + ", " + item.artists.join(", ")}
          onPress={() => router.push({ pathname: "/player", params: { trackId: item.id } })}>
          <Artwork title={item.title} uri={item.albumArt} size={133} radius={15} />
          <Text style={styles.name} numberOfLines={2}>{item.title}</Text>
          <Text style={styles.artist} numberOfLines={1}>{item.artists.join(", ")}</Text>
        </Pressable>}
      /> : <TrackListStatus message="새 곡을 불러오지 못했어요." onRetry={() => void refetch()} />}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 20 },
  title: { fontSize: 21, fontWeight: "800", letterSpacing: -0.5, marginHorizontal: 20, color: colors.onBackground },
  row: { paddingHorizontal: 20, paddingTop: 15, gap: 14 },
  card: { width: 133, gap: 3 },
  name: { fontSize: 15, fontWeight: "700", color: colors.onBackground, marginTop: 6 },
  artist: { fontSize: 13, color: colors.onBackgroundSubtle },
  pressed: { opacity: 0.6 },
});
