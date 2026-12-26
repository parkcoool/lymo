import type {
  CatalogItem, CatalogSearchInput, CatalogSearchOutput, CatalogSelection, CatalogSelectionOutput,
} from "@lymo/schemas/functions";
import { useQuery } from "@tanstack/react-query";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { callable } from "@/core/functions";
import { localActivity } from "@/entities/activity/activityStore";
import { useUserStore } from "@/entities/auth/model/userStore";
import Glyph from "@/shared/components/Glyph";
import Notice from "@/shared/components/Notice";
import ScreenTitle from "@/shared/components/ScreenTitle";
import TrackRow from "@/shared/components/TrackRow";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";
import usePlayerQueriesEnabled from "@/shared/hooks/usePlayerQueriesEnabled";

import Discovery from "./Discovery";
import { takeSuggestion } from "./searchDraft";

const searchCatalog = callable<CatalogSearchInput, CatalogSearchOutput>("searchCatalog");
const openCatalogTrack = callable<CatalogSelection, CatalogSelectionOutput>("openCatalogTrack");

function clock(seconds: number) {
  const n = Math.round(seconds);
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
}

function describe(item: CatalogItem) {
  const parts = [clock(item.durationInSeconds)];
  if (item.source !== "saved" || item.lineCount) parts.push(item.timed ? "싱크 가사" : "읽기 전용");
  if (item.lineCount) parts.push(`${item.lineCount}줄`);
  if (typeof item.firstLineAt === "number") parts.push(`첫 줄 ${clock(item.firstLineAt)}`);
  if (item.source === "saved") parts.push("Lymo");
  return parts.join(" · ");
}

function itemKey(item: CatalogItem) {
  return item.source === "saved" ? item.trackId : "provider-" + item.selection.providerId;
}

function recordSearch(data: CatalogSearchOutput | undefined) {
  localActivity(!data ? "outage" : data.items.length ? "matched" : data.providerUnavailable ? "outage" : "empty");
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
  const [focused, setFocused] = useState(false);
  const [catalogOnly, setCatalogOnly] = useState(false);
  const [opening, setOpening] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const request = useRef(0);
  const pendingSearch = useRef<{ term: string; catalogOnly: boolean; uid?: string; refresh?: boolean } | undefined>(undefined);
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
    if (pendingSearch.current?.uid && pendingSearch.current.uid !== uid) pendingSearch.current = undefined;
  }, [uid]);

  // Observe only user submissions. Query functions also run in the background
  // and skip fresh cache hits when going from one term back to another.
  useEffect(() => {
    const pending = pendingSearch.current;
    if (!pending || pending.refresh || !enabled || pending.term !== term || pending.catalogOnly !== catalogOnly) return;
    if (pending.uid && pending.uid !== uid) {
      pendingSearch.current = undefined;
      return;
    }
    pending.uid = uid;
    if (results.isPending || results.fetchStatus !== "idle") return;
    pendingSearch.current = undefined;
    recordSearch(results.isError ? undefined : results.data);
  }, [enabled, term, catalogOnly, uid, results.isPending, results.fetchStatus, results.isError, results.data]);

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
    return () => { request.current++; pendingSearch.current = undefined; };
  }, []));

  const submit = () => {
    if (!text.trim() || opening) return;
    Keyboard.dismiss();
    setFailure(undefined);
    if (term === text.trim()) {
      if (enabled && !results.isFetching) {
        const pending = { term, catalogOnly, uid, refresh: true };
        pendingSearch.current = pending;
        void results.refetch().then(response => {
          if (pendingSearch.current !== pending) return;
          pendingSearch.current = undefined;
          recordSearch(response.isError ? undefined : response.data);
        });
      }
    } else {
      request.current++;
      pendingSearch.current = { term: text.trim(), catalogOnly, uid };
      setTerm(text.trim());
    }
  };

  const toggleFilter = () => {
    request.current++;
    pendingSearch.current = term ? { term, catalogOnly: !catalogOnly, uid } : undefined;
    setFailure(undefined);
    setCatalogOnly(!catalogOnly);
  };

  const choose = async (item: CatalogItem) => {
    if (opening || !active || !uid) return;
    const pending = pendingSearch.current;
    if (pending && pending.term === term && pending.catalogOnly === catalogOnly && (!pending.uid || pending.uid === uid)) {
      localActivity("matched");
    }
    pendingSearch.current = undefined;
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
    if (value.trim() !== term) {
      pendingSearch.current = undefined;
      setTerm("");
    }
  };

  const empty = () => {
    if (!term) return text.trim() ? <Notice icon="search" title="제목과 가수를 함께 찾아보세요"
      message="괄호나 피처링 표기는 빼도 괜찮아요." action="검색하기" onPress={submit} /> : <Discovery />;
    if (authError && !uid) return <Notice title="Lymo에 연결하지 못했어요" message="인터넷 연결을 확인해 주세요." onPress={retryAuth} />;
    if (results.isFetching || !uid) return <View style={styles.loading}>
      <ActivityIndicator color={colors.accent} /><Text style={styles.helper}>곡을 찾고 있어요.</Text>
    </View>;
    if (results.isError || results.data?.providerUnavailable) return <Notice icon="sync" title="검색을 마치지 못했어요"
      message={message(results.error)} onPress={submit} />;
    return <Notice icon="music" title="검색 결과가 없어요" message={catalogOnly ?
      "Lymo에 등록된 곡에서 찾을 수 없어요." : "괄호나 피처링 표기를 빼고 검색해 보세요."}
      action={catalogOnly ? "전체에서 검색" : "검색어 수정"}
      onPress={() => catalogOnly ? toggleFilter() : input.current?.focus()} />;
  };

  return (
    <SafeAreaView style={styles.page} edges={["left", "right", "top"]}>
      <ScreenTitle title="검색" />
      <View style={styles.toolbar}>
        <View style={[styles.field, focused && styles.focus]}>
          <Glyph name="search" size={22} color={focused ? colors.onBackground : colors.onSurfaceSubtle} />
          <TextInput style={styles.input} ref={input} value={text} onChangeText={edit} placeholder="곡 제목 또는 가수"
            accessibilityLabel="곡 제목 또는 가수" placeholderTextColor={colors.onBackgroundSubtle}
            onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
            maxLength={120} autoCorrect={false} autoCapitalize="none" returnKeyType="search"
            selectionColor={colors.accent} onSubmitEditing={submit} />
          {!!text && <Pressable accessibilityRole="button" accessibilityLabel="검색어 지우기"
            style={styles.icon} onPress={() => { edit(""); input.current?.focus(); }}>
            <Glyph name="close" size={19} color={colors.onSurfaceSubtle} />
          </Pressable>}
          {!!text.trim() && <Pressable accessibilityRole="button" accessibilityLabel="곡 검색하기" style={styles.icon}
            disabled={!!opening} onPress={submit}>
            <View style={styles.go}><Glyph name="arrow" size={19} weight={2.5} color={colors.accentInk} /></View>
          </Pressable>}
        </View>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: catalogOnly }} disabled={!!opening}
          style={styles.check} onPress={toggleFilter}>
          <View style={[styles.radio, catalogOnly && styles.checked]}>
            {catalogOnly && <Glyph name="check" size={13} weight={3} color={colors.accentInk} />}
          </View>
          <Text style={[styles.helper, catalogOnly && styles.selected]}>Lymo에 등록된 곡만</Text>
        </Pressable>
        {!catalogOnly && (focused || !!term || !!text) &&
          <Text style={styles.disclosure}>곡을 찾기 위해 검색어를 LRCLIB에도 보내요.</Text>}
        {!!failure && <Text accessibilityLiveRegion="polite" style={styles.warning}>{failure}</Text>}
      </View>
      <FlatList
        data={term ? results.data?.items ?? [] : []}
        showsVerticalScrollIndicator={false}
        keyExtractor={itemKey}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListEmptyComponent={empty()}
        ListHeaderComponent={term && results.data?.items.length ? (
          <View>
            {results.isFetching ? (
              <Text style={styles.helper} accessibilityLiveRegion="polite">검색 결과를 새로 불러오고 있어요.</Text>
            ) : results.isError || results.data.providerUnavailable ? (
              <Pressable style={styles.refresh} accessibilityRole="button" disabled={!!opening} onPress={submit}>
                <Text style={styles.refreshText} accessibilityLiveRegion="polite">
                  {results.isError ? "새로 불러오지 못해 이전 결과를 보여 드려요." : "일부 검색 결과만 표시하고 있어요."}
                </Text>
                <Text style={styles.retry}>다시 검색</Text>
              </Pressable>
            ) : null}
            <Text style={styles.heading}>검색 결과 {results.data.items.length}곡</Text>
          </View>
        ) : null}
        renderItem={({ item }) => (
          <TrackRow {...item} albumLabel={item.album} busy={opening === itemKey(item)} disabled={!!opening} detail={describe(item)}
            onPress={() => void choose(item)} />
        )}
        ListFooterComponent={term && results.data?.items.some(item => !item.timed) ?
          <Text style={styles.footnote}>읽기 전용 곡은 재생에 맞춰 가사가 움직이지 않아요.</Text> : null}
      />
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  toolbar: { paddingHorizontal: 22, paddingTop: 8 },
  field: { flexDirection: "row", alignItems: "center", minHeight: 54, backgroundColor: colors.surface, borderRadius: 28,
    paddingLeft: 17, paddingRight: 5, borderWidth: 1, borderColor: "transparent" },
  focus: { borderColor: "#FFA078A0" },
  input: { color: colors.white, flex: 1, paddingLeft: 11, paddingVertical: 12, fontSize: 17, fontFamily: face.regular,
    letterSpacing: -0.45 },
  icon: { alignItems: "center", justifyContent: "center", width: 44, minHeight: 48 },
  go: { backgroundColor: colors.accent, borderRadius: 21, width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  check: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 8, minHeight: 46, marginLeft: 4 },
  radio: { width: 17, height: 17, borderRadius: 5, borderWidth: 1.3, borderColor: "#84838A",
    alignItems: "center", justifyContent: "center" },
  checked: { backgroundColor: colors.accent, borderColor: colors.accent },
  selected: { color: colors.accent },
  helper: { color: colors.onSurfaceSubtle, fontFamily: face.regular, fontSize: 14, letterSpacing: -0.26 },
  list: { paddingHorizontal: 22, paddingBottom: 36 },
  heading: { color: colors.onBackground, fontSize: 18, fontFamily: face.bold, paddingVertical: 12, letterSpacing: -0.4 },
  refresh: { flexDirection: "row", alignItems: "center", minHeight: 48, gap: 12, paddingVertical: 8,
    paddingHorizontal: 14, borderRadius: 14, backgroundColor: colors.surface },
  refreshText: { flex: 1, color: colors.onSurfaceSubtle, fontFamily: face.regular, fontSize: 14, lineHeight: 21 },
  retry: { color: colors.accent, fontFamily: face.bold, fontSize: 14 },
  warning: { color: colors.danger, paddingVertical: 6, fontSize: 14, fontFamily: face.medium },
  loading: { flexDirection: "row", alignSelf: "center", paddingVertical: 28, gap: 10 },
  disclosure: { color: colors.onBackgroundSubtle, lineHeight: 19, fontSize: 13, fontFamily: face.regular,
    letterSpacing: -0.3, marginLeft: 4, paddingBottom: 10 },
  footnote: { color: colors.onBackgroundSubtle, fontSize: 13, lineHeight: 21, fontFamily: face.regular, marginVertical: 20 },
});
