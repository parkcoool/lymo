import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { useUserStore } from "@/entities/auth/model/userStore";
import useNewTracksQuery from "@/entities/home/hooks/useNewTracksQuery";
import TrackRow from "@/shared/components/TrackRow";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";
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
      {data?.length ? data.map(item => <TrackRow {...item} key={item.id} onPress={() =>
        router.push({ pathname: "/player", params: { trackId: item.id } })} />)
        : <TrackListStatus message="새 곡을 불러오지 못했어요." onRetry={() => void refetch()} />}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 28, marginHorizontal: 23 },
  title: { fontSize: 22, fontFamily: face.bold, letterSpacing: -0.8, color: colors.onBackground, marginBottom: 9 },
});
