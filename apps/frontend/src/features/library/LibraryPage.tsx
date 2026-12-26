import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import type { FavoriteItem, FavoritePage, FavoritePageInput } from "@lymo/schemas/functions";
import { useInfiniteQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { callable } from "@/core/functions";
import { useUserStore } from "@/entities/auth/model/userStore";
import { openEntry } from "@/entities/library/openEntry";
import { clipKey, visitKey, type Clip, type Visit } from "@/entities/library/shelf";
import { useShelf } from "@/entities/library/ShelfProvider";
import Notice from "@/shared/components/Notice";
import ScreenTitle from "@/shared/components/ScreenTitle";
import TrackRow from "@/shared/components/TrackRow";
import { colors } from "@/shared/constants/colors";
import usePlayerQueriesEnabled from "@/shared/hooks/usePlayerQueriesEnabled";

const listFavorites = callable<FavoritePageInput, FavoritePage>("listFavorites");
const labels = { recent: "최근", favorite: "좋아요", line: "가사", word: "표현" };
type Category = keyof typeof labels;
type Entry = FavoriteItem | Clip | Visit;

function entryKey(item: Entry) {
  if ("kind" in item) return clipKey(item);
  return "storyId" in item ? item.storyId : visitKey(item);
}

function Remove({ label, onPress }: { label: string; onPress: () => void }) {
  return <Pressable accessibilityLabel={label} accessibilityRole="button" style={styles.remove} onPress={onPress}>
    <MaterialIcons name="close" color={colors.onBackgroundSubtle} size={19} />
  </Pressable>;
}

function ReadingCard({ clip, remove }: { clip: Clip; remove: () => void }) {
  return <View style={styles.card}>
    <Pressable accessibilityRole="button" accessibilityHint="노래에서 이 줄로 이동해요" onPress={() => openEntry(clip)}
      style={({ pressed }) => [styles.excerpt, pressed && styles.pressed]}>
      <Text style={styles.original}>{clip.text}</Text>
      {!!clip.meaning && <Text style={styles.translation}>{clip.meaning}</Text>}
      <Text style={styles.track} numberOfLines={2}>{clip.title} · {clip.artists.join(", ")} · {clip.line + 1}번째 줄</Text>
    </Pressable>
    <Remove label={clip.text + " 저장 취소"} onPress={remove} />
  </View>;
}

const goSearch = () => router.navigate("/search");

function EmptyShelf({ category }: { category: Category }) {
  if (category === "recent") return <Notice icon="history" title="최근에 본 곡이 없어요"
    message="곡을 열면 이 기기에 읽던 위치가 남아요." onPress={goSearch} action="곡 찾기" />;
  if (category === "favorite") return <Notice icon="favorite-border" title="좋아하는 곡을 모아 보세요"
    message="해석 화면에서 하트를 누르면 여기에 모여요." onPress={goSearch} action="곡 찾기" />;
  return <Notice icon={category === "line" ? "format-quote" : "auto-stories"} title={category === "line" ?
    "마음에 남은 가사를 모아 보세요" : "기억하고 싶은 표현을 모아 보세요"}
    message={category === "line" ? "가사 한 줄을 누르고 ‘가사 저장’을 선택하세요." :
      "가사를 누르면 그 줄에 나온 표현을 저장할 수 있어요."} action="곡 찾기" onPress={goSearch} />;
}

const normalize = (text: string) => text.normalize("NFKC").toLowerCase().replace(/\s+/gu, "");

export default function LibraryPage() {
  const { user, authError, retryAuth } = useUserStore();
  const { shelf, ready, error, savingFailed, retry, dispatch } = useShelf();
  const [category, setCategory] = useState<Category>("recent");
  const [search, setSearch] = useState("");
  const active = usePlayerQueriesEnabled();
  const uid = user?.uid;
  const favorites = useInfiniteQuery({
    queryKey: ["favorite-page", uid],
    initialPageParam: null as string | null,
    queryFn: async ({ signal, pageParam }) =>
      (await listFavorites(pageParam ? { after: pageParam } : {}, signal, uid)).data,
    getNextPageParam: page => page.next,
    enabled: category === "favorite" && !!uid && active, staleTime: 45_000, retry: false,
  });
  const isFavorite = category === "favorite";
  const disabled = category === "recent" && !shelf.remember;
  const entries: Entry[] = isFavorite
    ? Array.from(new Map(favorites.data?.pages.flatMap(page => page.items.map(item => [item.storyId, item] as const))).values())
    : category === "recent" ? shelf.visits : shelf.clips.filter(clip => clip.kind === category);
  const query = normalize(search);
  const visible = !query ? entries : entries.filter(item => {
    const body = "kind" in item ? item.text + " " + item.meaning : "";
    return normalize([item.title, ...item.artists, body].join(" ")).includes(query);
  });
  const clear = () => {
    if (category === "favorite") return;
    const name = category === "recent" ? "최근 기록" : "저장한 " + labels[category];
    Alert.alert(name + " 전체 삭제", "이 기기에서 " + name + "을 모두 지울까요? 되돌릴 수 없어요.", [
      { text: "취소", style: "cancel" },
      { text: "전체 삭제", style: "destructive", onPress: () =>
        dispatch(category === "recent" ? { type: "forget" } : { type: "deleteClips", kind: category }) },
    ]);
  };
  const spinner = <ActivityIndicator style={styles.spinner} color={colors.accent} />;
  const empty = () => {
    if (!user && authError) return <Notice title="로그인하지 못했어요" onPress={retryAuth} />;
    if (!isFavorite && error) return <Notice title="보관함을 열지 못했어요" onPress={retry} />;
    if (!uid || (isFavorite ? favorites.isPending : !ready)) return spinner;
    if (isFavorite && favorites.isError) return <Notice title="좋아요를 불러오지 못했어요"
      message="연결을 확인해 주세요." onPress={() => void favorites.refetch()} />;
    if (isFavorite && favorites.hasNextPage) return null;
    if (disabled) return <Notice icon="history-toggle-off" title="최근 기록을 남기지 않아요"
      message="기록을 켜면 이 기기에서 읽던 곳부터 이어 볼 수 있어요." action="기록 켜기"
      onPress={() => dispatch({ type: "history", enabled: true })} />;
    if (query) return <Notice title="일치하는 항목이 없어요" action="검색어 지우기" onPress={() => setSearch("")} />;
    return <EmptyShelf category={category} />;
  };
  const row = (item: Entry) => {
    if ("kind" in item) return <ReadingCard clip={item} remove={() =>
      Alert.alert("저장을 취소할까요?", item.text, [
        { text: "닫기", style: "cancel" },
        { text: "저장 취소", style: "destructive", onPress: () => dispatch({ type: "toggle", clip: item }) },
      ])} />;
    const detail = [item.language === "ko" ? "한국어 해석" : "영어 해석"];
    if ("viewedAt" in item) {
      if (item.pending) detail.push("해석 확인하기");
      else if (item.line !== undefined) detail.push((item.line + 1) + "번째 줄부터");
    }
    return <TrackRow {...item} detail={detail.join(" · ")} onPress={() => openEntry(item)}
      suffix={"viewedAt" in item && <Remove label={item.title + " 기록 삭제"}
        onPress={() => dispatch({ type: "forget", key: visitKey(item) })} />} />;
  };
  return <SafeAreaView style={styles.page} edges={["left", "right", "top"]}>
    <ScreenTitle title="보관함" />
    <View style={styles.switcher} accessibilityRole="tablist">
      {(Object.keys(labels) as Category[]).map(key => <Pressable key={key}
        accessibilityRole="tab" accessibilityState={{ selected: category === key }}
        onPress={() => { setCategory(key); setSearch(""); }}
        style={[styles.tab, category === key && styles.selected]}>
        <Text style={[styles.tabText, category === key && styles.chosen]}>{labels[key]}</Text>
      </Pressable>)}
    </View>
    <FlatList<Entry>
      key={category}
      contentContainerStyle={styles.list}
      data={visible}
      keyExtractor={entryKey}
      renderItem={({ item }) => row(item)}
      onRefresh={isFavorite && uid ? () => { void favorites.refetch(); } : undefined}
      refreshing={isFavorite && favorites.isRefetching}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      ListHeaderComponent={<>
        {!isFavorite && savingFailed && <Notice title="이 기기에 변경 사항을 저장하지 못했어요" onPress={retry} />}
        {!isFavorite && (entries.length >= 5 || !!search) && <View style={styles.field}>
          <MaterialIcons name="search" color={colors.onSurfaceSubtle} size={21} />
          <TextInput style={styles.filter} value={search} onChangeText={setSearch} maxLength={100}
            accessibilityLabel="보관함에서 찾기" placeholder={labels[category] + "에서 찾기"}
            placeholderTextColor={colors.onSurfaceSubtle} returnKeyType="done" />
          {!!search && <Remove label="검색어 지우기" onPress={() => setSearch("")} />}
        </View>}
        {!isFavorite && !!entries.length && <View style={styles.toolbar}>
          <Text style={styles.track}>이 기기에 저장됨 · {entries.length}개</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={labels[category] + " 전체 삭제"} style={styles.clear}
            onPress={clear}><Text style={styles.helper}>전체 삭제</Text></Pressable>
        </View>}
      </>}
      ListEmptyComponent={empty()}
      ListFooterComponent={isFavorite && (favorites.isFetchingNextPage ? spinner :
        favorites.isError && entries.length ? <Notice title="목록을 새로 불러와 주세요" action="새로고침"
          onPress={() => void favorites.refetch()} /> :
        favorites.hasNextPage ? <Pressable accessibilityRole="button" style={styles.more}
          onPress={() => void favorites.fetchNextPage()}><Text style={styles.action}>더 보기</Text></Pressable> : null) || null}
    />
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  switcher: { flexDirection: "row", padding: 4, backgroundColor: colors.surface, borderRadius: 15, marginHorizontal: 20, marginBottom: 10 },
  tab: { flex: 1, justifyContent: "center", alignItems: "center", paddingVertical: 9, borderRadius: 12, minHeight: 42 },
  tabText: { fontSize: 15, fontWeight: "600", color: colors.onSurfaceSubtle },
  selected: { backgroundColor: colors.elevated },
  chosen: { color: colors.accent, fontWeight: "800" },
  list: { paddingHorizontal: 20, paddingBottom: 40 },
  toolbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  helper: { fontSize: 14, color: colors.onSurfaceSubtle },
  clear: { minHeight: 46, justifyContent: "center", paddingLeft: 10 },
  remove: { width: 44, minHeight: 48, alignItems: "center", justifyContent: "center" },
  spinner: { marginVertical: 36 },
  field: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 7, paddingLeft: 14, backgroundColor: colors.surface, borderRadius: 14 },
  filter: { flex: 1, minHeight: 48, fontSize: 15, color: colors.white },
  card: { flexDirection: "row", backgroundColor: colors.surface, marginBottom: 12, borderRadius: 18, paddingLeft: 17, paddingRight: 3 },
  excerpt: { flex: 1, gap: 5, paddingVertical: 18 },
  original: { fontSize: 18, fontWeight: "700", color: colors.onSurface, lineHeight: 26 },
  translation: { fontSize: 15, color: colors.accent, lineHeight: 23 },
  track: { fontSize: 13, lineHeight: 20, color: colors.onBackgroundSubtle },
  pressed: { opacity: 0.55 },
  more: { minHeight: 52, alignItems: "center", justifyContent: "center" },
  action: { color: colors.accent, fontSize: 16, fontWeight: "600" },
});
