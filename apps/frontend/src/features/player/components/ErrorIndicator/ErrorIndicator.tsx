import { Stack, useRouter } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { playerError } from "@/features/player/utils/playerError";
import { suggestSearch } from "@/features/search/searchDraft";
import Notice from "@/shared/components/Notice";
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
  const { setIsSynced } = useSyncStore();
  const search = () => {
    if (suggestion) suggestSearch(suggestion.title, suggestion.artist);
    setIsSynced(false);
    router.dismissTo("/search");
  };
  return (
    <SafeAreaView style={styles.page}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView contentContainerStyle={styles.content}>
        <Notice icon="music" title={playerError(error)}
          message={suggestion ? "제목과 가수로 검색해서 원하는 버전을 골라 보세요." : undefined}
          action="직접 검색" onPress={search} />
        {retry && <Pressable accessibilityRole="button" style={styles.button}
          accessibilityState={{ disabled: retrying, busy: retrying }} disabled={retrying} onPress={retry}>
          <Text style={styles.text}>{retrying ? "다시 시도 중" : "다시 시도"}</Text>
        </Pressable>}
        <Pressable accessibilityRole="button" style={styles.button} onPress={() => router.dismissTo("/")}>
          <Text style={styles.text}>홈으로</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, justifyContent: "center", padding: 22, gap: 6 },
  button: { flexDirection: "row", alignItems: "center", justifyContent: "center", minHeight: 48 },
  text: { color: colors.onBackground, fontSize: 16, fontFamily: face.medium },
});
