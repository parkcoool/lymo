import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { openEntry } from "@/entities/library/openEntry";
import { useShelf } from "@/entities/library/ShelfProvider";
import ScreenTitle from "@/shared/components/ScreenTitle";
import { colors } from "@/shared/constants/colors";

import HomeTop from "../HomeTop";
import NewTracksSection from "../NewTracksSection";
import PopularTracksSection from "../PopularTracksSection";

function Resume() {
  const { shelf } = useShelf();
  const latest = shelf.visits[0];
  if (!latest) return null;
  return <Pressable accessibilityRole="button" accessibilityLabel={"이어서 보기, " + latest.title}
    onPress={() => openEntry(latest)} style={({ pressed }) => [styles.resume, pressed && styles.pressed]}>
    <MaterialIcons name="history" color={colors.accent} size={22} />
    <Text style={styles.resumeLabel}>{latest.pending ? "해석 확인" : "이어서 보기"}</Text>
    <Text style={styles.resumeTitle} numberOfLines={1}>{latest.title}</Text>
    <MaterialIcons name="chevron-right" color={colors.onBackgroundSubtle} size={20} />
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
    <SafeAreaView style={styles.page} edges={["top", "right", "left"]}>
      <ScrollView contentContainerStyle={styles.body}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh}
          colors={[colors.accent]} progressBackgroundColor={colors.surface} />}>
        <ScreenTitle />
        <View style={styles.top}>
          <HomeTop />
          <Resume />
        </View>
        <PopularTracksSection />
        <NewTracksSection />
        <Pressable style={styles.explore} onPress={() => router.navigate("/search")} accessibilityRole="button">
          <MaterialIcons name="search" size={21} color={colors.accent} />
          <Text style={styles.resumeLabel}>다른 곡 찾아보기</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  body: { paddingBottom: 40 },
  top: { gap: 10, marginHorizontal: 20, marginTop: 4 },
  resume: { minHeight: 54, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: colors.surface,
    borderRadius: 16, flexDirection: "row", alignItems: "center", gap: 8 },
  pressed: { opacity: 0.6 },
  resumeLabel: { color: colors.accent, fontWeight: "600", fontSize: 14 },
  resumeTitle: { flex: 1, color: colors.onSurface, marginLeft: 4, fontSize: 15, fontWeight: "600" },
  explore: { marginTop: 18, marginHorizontal: 20, flexDirection: "row", alignItems: "center", gap: 8,
    minHeight: 50, justifyContent: "center", backgroundColor: colors.surface, borderRadius: 16 },
});
