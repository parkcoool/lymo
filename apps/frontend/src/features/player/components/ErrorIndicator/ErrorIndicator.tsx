import { LinearGradient } from "expo-linear-gradient";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { playerProblem } from "@/features/player/utils/playerError";
import { suggestSearch } from "@/features/search/searchDraft";
import Glyph from "@/shared/components/Glyph";
import Vinyl from "@/shared/components/Vinyl";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";
import { useSyncStore } from "@/shared/models/syncStore";

interface ErrorIndicatorProps {
  error: Error;
  retry?: () => Promise<void>;
  retrying?: boolean;
  suggestion?: { title: string; artist?: string };
}

export default function ErrorIndicator({ error, retry, retrying, suggestion }: ErrorIndicatorProps) {
  const router = useRouter();
  const { source, trackId } = useLocalSearchParams();
  const { setIsSynced } = useSyncStore();
  const { height, width } = useWindowDimensions();
  const { title, detail, searchFirst } = playerProblem(error);
  const search = () => {
    if (suggestion) suggestSearch(suggestion.title, suggestion.artist);
    // A manual search/library route can sit on top of an active
    // device session. Leave the listener connected when it does.
    if (source === "device" && !trackId) setIsSynced(false);
    router.dismissTo("/search");
  };
  const lookup = searchFirst || !retry;
  const record = Math.round(Math.min(width * 0.4, height * 0.21, 165));
  function action(find: boolean, primary: boolean) {
    const busy = !!retrying && !find;
    const icon = primary ? colors.accentInk : colors.onSurfaceSubtle;
    return <Pressable accessibilityRole="button"
      accessibilityState={{ disabled: busy, busy }} disabled={busy} onPress={find ? search : retry}
      style={({ pressed }) => [styles.action, primary && styles.primary, (pressed || busy) && styles.pressed]}>
      {busy ? <ActivityIndicator size="small" color={icon} /> :
        <Glyph name={find ? "search" : "sync"} color={icon} size={20} weight={2} />}
      <Text style={[styles.actionText, primary && styles.mainText]}>
        {find ? "직접 검색" : busy ? "다시 시도 중" : "다시 시도"}
      </Text>
    </Pressable>;
  }

  return (
    <SafeAreaView style={styles.page}>
      <Stack.Screen options={{ headerShown: false }} />
      <LinearGradient pointerEvents="none" colors={["#2D2024", colors.background]}
        style={styles.wash} />
      <Pressable accessibilityRole="button" onPress={() => router.dismissTo("/")}
        style={({ pressed }) => [styles.home, pressed && styles.pressed]}>
        <Glyph name="back" size={23} /><Text style={styles.homeLabel}>홈으로</Text>
      </Pressable>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.center}>
          <View style={styles.art} importantForAccessibility="no-hide-descendants">
            <Vinyl size={record} />
            <View style={styles.badge}>
              <Glyph name={lookup ? "search" : "sync"} size={25} weight={2} color={colors.accent} />
            </View>
          </View>
          {!!suggestion?.title && <Text numberOfLines={2} style={styles.track}>
            {[suggestion.title, suggestion.artist].filter(Boolean).join("  ·  ")}
          </Text>}
          <Text textBreakStrategy="balanced" accessibilityRole="header" accessibilityLiveRegion="polite"
            style={styles.title}>{title}</Text>
          <Text textBreakStrategy="balanced" style={styles.detail}>{detail}</Text>
          <View style={styles.actions}>
            {action(lookup, true)}
            {!!retry && action(!lookup, false)}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  wash: { position: "absolute", top: 0, left: 0, right: 0, height: "58%" },
  home: { marginLeft: 7, paddingHorizontal: 9, minHeight: 52, alignSelf: "flex-start", gap: 5,
    flexDirection: "row", alignItems: "center" },
  homeLabel: { fontFamily: face.medium, color: colors.onBackground, fontSize: 16 },
  content: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 22, paddingTop: 16, paddingBottom: 56 },
  center: { alignItems: "center", alignSelf: "center", width: "100%", maxWidth: 440 },
  art: { transform: [{ rotate: "-12deg" }], marginBottom: 35 },
  badge: { position: "absolute", right: -4, bottom: -3, alignItems: "center", justifyContent: "center",
    backgroundColor: colors.primaryBackground, borderRadius: 40, borderWidth: 4, borderColor: "#1B151A", width: 58, height: 58 },
  track: { color: colors.accent, fontSize: 14, fontFamily: face.medium, marginBottom: 8, textAlign: "center" },
  title: { fontSize: 24, lineHeight: 32, color: colors.onBackground, letterSpacing: -0.8, fontFamily: face.bold,
    textAlign: "center" },
  detail: { marginTop: 10, maxWidth: 280, fontSize: 16, lineHeight: 24, color: colors.onSurfaceSubtle,
    fontFamily: face.regular, letterSpacing: -0.3, textAlign: "center" },
  actions: { marginTop: 32, width: "100%", maxWidth: 299, alignItems: "center", gap: 7 },
  action: { minHeight: 52, borderRadius: 30, alignItems: "center", justifyContent: "center", flexDirection: "row",
    gap: 8, paddingVertical: 12, paddingHorizontal: 16 },
  primary: { width: "100%", backgroundColor: colors.accent },
  actionText: { color: colors.onSurfaceSubtle, fontSize: 16, fontFamily: face.medium, flexShrink: 1, textAlign: "center" },
  mainText: { color: colors.accentInk, fontFamily: face.bold },
  pressed: { opacity: 0.6 },
});
