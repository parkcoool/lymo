import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { openEntry } from "@/entities/library/openEntry";
import { useShelf } from "@/entities/library/ShelfProvider";
import Glyph from "@/shared/components/Glyph";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

import HomeTop from "../HomeTop";
import NewTracksSection from "../NewTracksSection";
import PopularTracksSection from "../PopularTracksSection";

function Resume() {
  const { shelf } = useShelf();
  const latest = shelf.visits[0];
  if (!latest) return null;
  const label = latest.pending ? "해석 확인" : latest.line === undefined ? "다시 읽기" : `${latest.line + 1}번째 줄부터`;
  return <Pressable accessibilityRole="button" accessibilityLabel={label + ", " + latest.title}
    accessibilityHint="재생과 별개로 저장된 위치를 열어요."
    onPress={() => openEntry(latest)} style={({ pressed }) => [styles.resume, pressed && styles.pressed]}>
    <Glyph name="clock" color={colors.accent} size={19} />
    <Text style={styles.resumeLabel} maxFontSizeMultiplier={1.5}>{label}</Text>
    <Text style={styles.resumeTitle} numberOfLines={1}>{latest.title}</Text>
    <Glyph name="next" color={colors.onBackgroundSubtle} size={19} />
  </Pressable>;
}

export default function HomePage() {
  const client = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all(["new-tracks", "popular-tracks"].map(key =>
        client.refetchQueries({ queryKey: [key], type: "active" })));
    } finally {
      setRefreshing(false);
    }
  };
  return (
    <SafeAreaView style={styles.page} edges={["right", "left"]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh}
          colors={[colors.accent]} progressBackgroundColor={colors.surface} />}>
        <HomeTop><Resume /></HomeTop>
        <PopularTracksSection />
        <NewTracksSection />
        <Pressable style={styles.explore} onPress={() => router.navigate("/search")} accessibilityRole="button">
          <Glyph name="search" size={21} color={colors.accent} />
          <Text style={styles.resumeLabel}>다른 곡 찾아보기</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  body: { paddingBottom: 40 },
  resume: { minHeight: 55, marginHorizontal: 23, paddingVertical: 10, borderBottomWidth: 0.6,
    borderBottomColor: colors.divider, flexDirection: "row", alignItems: "center", gap: 8 },
  pressed: { opacity: 0.6 },
  resumeLabel: { color: colors.accent, fontFamily: face.medium, fontSize: 14, letterSpacing: -0.35 },
  resumeTitle: { flex: 1, color: colors.onSurface, marginLeft: 4, fontSize: 15, fontFamily: face.medium, letterSpacing: -0.35 },
  explore: { marginTop: 23, marginHorizontal: 23, flexDirection: "row", alignItems: "center", gap: 8,
    minHeight: 50, justifyContent: "center", backgroundColor: colors.surface, borderRadius: 26 },
});
