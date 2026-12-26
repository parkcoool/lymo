import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import type {
  CatalogItem, CatalogSearchInput, CatalogSearchOutput, CatalogSelection, CatalogSelectionOutput,
} from "@lymo/schemas/functions";
import { useQuery } from "@tanstack/react-query";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { callable } from "@/core/functions";
import { useUserStore } from "@/entities/auth/model/userStore";
import Notice from "@/shared/components/Notice";
import ScreenTitle from "@/shared/components/ScreenTitle";
import TrackRow from "@/shared/components/TrackRow";
import { colors } from "@/shared/constants/colors";
import usePlayerQueriesEnabled from "@/shared/hooks/usePlayerQueriesEnabled";

import { takeSuggestion } from "./searchDraft";

const searchCatalog = callable<CatalogSearchInput, CatalogSearchOutput>("searchCatalog");
const openCatalogTrack = callable<CatalogSelection, CatalogSelectionOutput>("openCatalogTrack");

function clock(seconds: number) {
  const n = Math.round(seconds);
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
}

function describe(item: CatalogItem) {
  const parts = [clock(item.durationInSeconds), item.timed ? "시간 가사" : "읽기 전용"];
  if (item.lineCount) parts.push(`${item.lineCount}줄`);
  if (typeof item.firstLineAt === "number") parts.push(`첫 줄 ${clock(item.firstLineAt)}`);
  if (item.source === "saved") parts.push("Lymo");
  if (item.album) parts.push(item.album);
  return parts.join(" · ");
}

function itemKey(item: CatalogItem) {
  return item.source === "saved" ? item.trackId : "provider-" + item.selection.providerId;
}

function message(error: unknown) {
  if (error && typeof error === "object" && "code" in error) {
    switch (String(error.code).split("/").at(-1)) {
      case "resource-exhausted": return "검색이 많아요. 잠시 후 다시 시도해 주세요.";
      case "not-found": return "곡 정보가 바뀌었어요. 다시 검색해 주세요.";
      case "invalid-argument": return "제목이나 가수 이름을 확인해 주세요.";
      case "unauthenticated": return "앱 인증을 다시 확인해 주세요.";
    }
  }
  return "연결을 확인하고 다시 시도해 주세요.";
}

export default function SearchPage() {
  const { user, authError, retryAuth } = useUserStore();
  const active = usePlayerQueriesEnabled();
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");
  const [catalogOnly, setCatalogOnly] = useState(false);
  const [opening, setOpening] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const request = useRef(0);
  const input = useRef<TextInput>(null);
  const uid = user?.uid;
  const enabled = !!term && !!uid && active;
  const results = useQuery({
    queryKey: ["catalog", uid, term, catalogOnly],
    queryFn: async ({ signal }) => (await searchCatalog({ query: term, catalogOnly }, signal, uid)).data,
    enabled, staleTime: 2 * 60_000, gcTime: 5 * 60_000, retry: false,
  });

  useEffect(() => {
    request.current++;
    setOpening(undefined);
  }, [uid]);

  useFocusEffect(useCallback(() => {
    const draft = takeSuggestion();
    if (draft) {
      setText(draft);
      setTerm("");
      setFailure(undefined);
      setCatalogOnly(false);
      input.current?.focus();
    }
    setOpening(undefined);
    return () => { request.current++; };
  }, []));

  const submit = () => {
    if (!text.trim() || opening) return;
    Keyboard.dismiss();
    setFailure(undefined);
    if (term === text.trim()) {
      if (enabled && !results.isFetching) void results.refetch();
    } else setTerm(text.trim());
  };

  const choose = async (item: CatalogItem) => {
    if (opening || !active || !uid) return;
    const id = ++request.current;
    setOpening(itemKey(item));
    setFailure(undefined);
    try {
      const trackId = item.source === "saved" ? item.trackId :
        (await openCatalogTrack(item.selection, undefined, uid)).data.trackId;
      if (request.current !== id) return;
      router.push({ pathname: "/player", params: { trackId } });
    } catch (error) {
      if (request.current === id) setFailure(message(error));
    } finally {
      if (request.current === id) setOpening(undefined);
    }
  };
  const edit = (value: string) => {
    request.current++;
    setFailure(undefined);
    setOpening(undefined);
    setText(value);
    if (value.trim() !== term) setTerm("");
  };

  const empty = () => {
    if (!term) return <Notice icon="manage-search" title="어떤 곡이 궁금하세요?"
      message={"제목과 가수를 함께 입력하면 더 정확해요.\n기기 연동 없이도 해석을 읽을 수 있어요."} />;
    if (authError && !uid) return <Notice title="로그인하지 못했어요" onPress={retryAuth} />;
    if (results.isFetching || !uid) return <View style={styles.loading}>
      <ActivityIndicator color={colors.accent} /><Text style={styles.helper}>곡을 찾고 있어요.</Text>
    </View>;
    if (results.isError || results.data?.providerUnavailable) return <Notice icon="cloud-off" title="검색을 마치지 못했어요"
      message={message(results.error)} onPress={submit} />;
    return <Notice icon="music-off" title="검색 결과가 없어요" message={catalogOnly ?
      "Lymo에 등록된 곡에서 찾을 수 없어요." : "괄호나 피처링 표기를 빼고 검색해 보세요."}
      action={catalogOnly ? "전체에서 검색" : "검색어 수정"}
      onPress={() => catalogOnly ? setCatalogOnly(false) : input.current?.focus()} />;
  };

  return (
    <SafeAreaView style={styles.page} edges={["left", "right", "top"]}>
      <ScreenTitle title="검색" />
      <View style={styles.toolbar}>
        <View style={styles.field}>
          <TextInput style={styles.input} ref={input} value={text} onChangeText={edit} placeholder="곡 제목 또는 가수"
            accessibilityLabel="곡 제목 또는 가수" placeholderTextColor={colors.onBackgroundSubtle}
            maxLength={120} autoCorrect={false} autoCapitalize="none" returnKeyType="search"
            selectionColor={colors.accent} onSubmitEditing={submit} />
          {!!text && <Pressable accessibilityRole="button" accessibilityLabel="검색어 지우기"
            style={styles.icon} onPress={() => { edit(""); input.current?.focus(); }}>
            <MaterialIcons name="cancel" size={20} color={colors.onBackgroundSubtle} />
          </Pressable>}
          <Pressable accessibilityRole="button" accessibilityLabel="곡 검색하기" style={styles.icon}
            disabled={!text.trim() || !!opening} onPress={submit}>
            <MaterialIcons name="search" size={26} color={text.trim() ? colors.accent : colors.onBackgroundSubtle} />
          </Pressable>
        </View>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: catalogOnly }} disabled={!!opening}
          style={styles.check} onPress={() => { setFailure(undefined); setCatalogOnly(!catalogOnly); }}>
          <MaterialIcons name={catalogOnly ? "check-circle" : "radio-button-unchecked"} size={19}
            color={catalogOnly ? colors.accent : colors.onBackgroundSubtle} />
          <Text style={styles.helper}>Lymo에 등록된 곡만</Text>
        </Pressable>
        {!!failure && <Text accessibilityLiveRegion="polite" style={styles.warning}>{failure}</Text>}
      </View>
      <FlatList
        data={term ? results.data?.items ?? [] : []}
        keyExtractor={itemKey}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListEmptyComponent={empty()}
        ListHeaderComponent={term && results.data?.items.length ? (
          <View>
            {results.data.providerUnavailable && <Text style={styles.warning}>일부 검색 결과만 표시하고 있어요.</Text>}
            <Text style={styles.heading}>검색 결과 {results.data.items.length}곡</Text>
          </View>
        ) : null}
        renderItem={({ item }) => (
          <TrackRow {...item} busy={opening === itemKey(item)} disabled={!!opening} detail={describe(item)}
            onPress={() => void choose(item)} />
        )}
        ListFooterComponent={!catalogOnly ? <Text style={styles.footnote}>
          검색어는 곡을 찾기 위해 LRCLIB에도 전송돼요. 읽기 전용 곡은 자동으로 가사를 따라가지 않아요.
        </Text> : null}
      />
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  toolbar: { paddingHorizontal: 20, paddingTop: 6 },
  field: { flexDirection: "row", alignItems: "center", minHeight: 54, backgroundColor: colors.surface, borderRadius: 16, paddingRight: 6 },
  input: { color: colors.white, flex: 1, paddingLeft: 17, paddingVertical: 13, fontSize: 17 },
  icon: { alignItems: "center", justifyContent: "center", width: 44, minHeight: 48 },
  check: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 7, minHeight: 48 },
  helper: { color: colors.onBackgroundSubtle, fontSize: 14 },
  list: { paddingHorizontal: 20, paddingBottom: 36 },
  heading: { color: colors.onBackground, fontSize: 17, fontWeight: "700", paddingVertical: 12 },
  warning: { color: colors.danger, paddingVertical: 6, fontSize: 14 },
  loading: { flexDirection: "row", alignSelf: "center", paddingVertical: 28, gap: 10 },
  footnote: { color: colors.onBackgroundSubtle, fontSize: 13, lineHeight: 21, marginVertical: 20, paddingHorizontal: 6 },
});
