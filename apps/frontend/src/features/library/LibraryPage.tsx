import type { FavoriteItem, FavoritePage, FavoritePageInput } from "@lymo/schemas/functions";
import { useIsFocused } from "@react-navigation/native";
import { useInfiniteQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { callable } from "@/core/functions";
import { useUserStore } from "@/entities/auth/model/userStore";
import { openEntry, sampleId } from "@/entities/library/openEntry";
import { availableCards } from "@/entities/library/review";
import { clipKey, visitKey, type Clip, type Visit } from "@/entities/library/shelf";
import ShelfIssue from "@/entities/library/ShelfIssue";
import { useShelf } from "@/entities/library/ShelfProvider";
import Glyph from "@/shared/components/Glyph";
import Notice from "@/shared/components/Notice";
import { showPrompt } from "@/shared/components/Prompt";
import ScreenTitle from "@/shared/components/ScreenTitle";
import TabStrip from "@/shared/components/TabStrip";
import TrackRow from "@/shared/components/TrackRow";
import { Sleeve } from "@/shared/components/Vinyl";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";
import usePlayerQueriesEnabled from "@/shared/hooks/usePlayerQueriesEnabled";

import Practice from "./Practice";
import ReadingCard from "./ReadingCard";

const listFavorites = callable<FavoritePageInput, FavoritePage>("listFavorites");
const labels = { recent: "최근", favorite: "좋아요", line: "가사", word: "표현" };
type Category = keyof typeof labels;
type Entry = FavoriteItem | Clip | Visit;

function entryKey(item: Entry) {
  if ("kind" in item) return clipKey(item);
  return "viewedAt" in item ? visitKey(item) : item.storyId;
}

function Remove({ label, onPress }: { label: string; onPress: () => void }) {
  return <Pressable accessibilityLabel={label} accessibilityRole="button" style={styles.remove} onPress={onPress}>
    <Glyph name="close" color={colors.onBackgroundSubtle} size={19} />
  </Pressable>;
}

const goSearch = () => router.navigate("/search");

function EmptyShelf({ category }: { category: Category }) {
  const { height } = useWindowDimensions();
  const editions = { recent: 0, favorite: 1, line: 7, word: 8 };
  const art = <View style={[styles.empty, { marginTop: Math.min(70, height * 0.06) }]}>
    <Sleeve title={labels[category]} fallback={editions[category]} size={Math.min(131, height * 0.16)} />
  </View>;
  if (category === "recent") return <Notice art={art} title="최근에 본 곡이 없어요"
    message="곡을 열면 이 기기에 읽던 위치가 남아요." onPress={goSearch} action="곡 찾기" />;
  if (category === "favorite") return <Notice art={art} title="좋아하는 곡을 모아 보세요"
    message="해석 화면에서 하트를 누르면 여기에 모여요." onPress={goSearch} action="곡 찾기" />;
  return <Notice art={art} title={category === "line" ?
    "마음에 남은 한 줄을 간직해요" : "다시 보고 싶은 표현을 모아 보세요"}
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
  const focused = useIsFocused();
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
  const cards = availableCards(visible);
  const clear = () => {
    if (category === "favorite") return;
    const name = category === "recent" ? "최근 기록" : "저장한 " + labels[category];
    showPrompt({
      title: name + " 전체 삭제", message: "이 기기에서 " + name + (category === "line" ? "를" : "을") + " 모두 지울까요? 되돌릴 수 없어요.",
      tone: "remove", confirm: "전체 삭제", onConfirm: () =>
        dispatch(category === "recent" ? { type: "forget" } : { type: "deleteClips", kind: category }),
    });
  };
  const spinner = <ActivityIndicator style={styles.spinner} color={colors.accent} />;
  const empty = () => {
    if (!user && authError) return <Notice title="Lymo에 연결하지 못했어요" message="인터넷 연결을 확인해 주세요." onPress={retryAuth} />;
    if (!isFavorite && error) return <ShelfIssue />;
    if (!uid || (isFavorite ? favorites.isPending : !ready)) return spinner;
    if (isFavorite && favorites.isError) return <Notice title="좋아요를 불러오지 못했어요"
      message="연결을 확인해 주세요." onPress={() => void favorites.refetch()} />;
    if (isFavorite && favorites.hasNextPage) return null;
    if (disabled) return <Notice icon="clock" title="최근 기록을 남기지 않아요"
      message="기록을 켜면 이 기기에서 읽던 곳부터 이어 볼 수 있어요." action="기록 켜기"
      onPress={() => dispatch({ type: "history", enabled: true })} />;
    if (query) return <Notice title="일치하는 항목이 없어요" action="검색어 지우기" onPress={() => setSearch("")} />;
    return <EmptyShelf category={category} />;
  };
  const row = (item: Entry) => {
    if ("kind" in item) return <ReadingCard clip={item} remove={() =>
      showPrompt({
        title: "저장을 취소할까요?", message: item.text, tone: "remove", confirm: "저장 취소", cancel: "닫기",
        onConfirm: () => dispatch({ type: "removeClip", clip: item }),
      })} />;
    const detail = [item.language === "ko" ? "한국어 해석" : "영어 해석"];
    if ("viewedAt" in item) {
      if (item.pending) detail.push("해석 확인하기");
      else if (item.line !== undefined) detail.push((item.line + 1) + "번째 줄부터");
    }
    return <TrackRow {...item} sample={item.trackId === sampleId} detail={detail.join(" · ")} onPress={() => openEntry(item)}
      suffix={"viewedAt" in item && <Remove label={item.title + " 기록 삭제"}
        onPress={() => dispatch({ type: "forget", key: visitKey(item) })} />} />;
  };
  return <SafeAreaView style={styles.page} edges={["left", "right", "top"]}>
    <ScreenTitle title="보관함" />
    <View style={styles.switcher}>
      <TabStrip labels={labels} value={category} onSelect={key => { setCategory(key); setSearch(""); }} />
    </View>
    <FlatList<Entry>
      showsVerticalScrollIndicator={false}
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
          <Glyph name="search" color={colors.onSurfaceSubtle} size={21} />
          <TextInput style={styles.filter} value={search} onChangeText={setSearch} maxLength={100}
            accessibilityLabel="보관함에서 찾기" placeholder={labels[category] + "에서 찾기"}
            placeholderTextColor={colors.onSurfaceSubtle} returnKeyType="done" />
          {!!search && <Remove label="검색어 지우기" onPress={() => setSearch("")} />}
        </View>}
        {!isFavorite && !!entries.length && <View style={styles.toolbar}>
          {uid && focused && !!cards.length
            ? <Practice key={uid} cards={cards} />
            : <Text style={styles.track}>{query ? "검색 결과 " + visible.length + "개" : entries.length + "개 · 이 기기에 저장됨"}</Text>}
          {!query && <Pressable accessibilityRole="button" accessibilityLabel={labels[category] + " 전체 삭제"} style={styles.clear}
            onPress={clear}><Text style={styles.helper}>전체 삭제</Text></Pressable>}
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
  switcher: { marginHorizontal: 22, marginBottom: 6 },
  list: { paddingHorizontal: 22, paddingBottom: 36 },
  empty: { transform: [{ rotate: "-7deg" }], marginBottom: 25 },
  toolbar: { flexDirection: "row", flexWrap: "wrap", minHeight: 48, alignItems: "center", justifyContent: "space-between" },
  helper: { fontSize: 14, fontFamily: face.medium, letterSpacing: -0.3, color: colors.onSurfaceSubtle },
  clear: { minHeight: 46, justifyContent: "center", paddingLeft: 10 },
  remove: { marginRight: -12, width: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
  spinner: { marginVertical: 36 },
  field: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 7, paddingHorizontal: 16, backgroundColor: colors.surface, borderRadius: 24 },
  filter: { flex: 1, minHeight: 48, fontFamily: face.regular, letterSpacing: -0.3, fontSize: 16, color: colors.white },
  track: { fontFamily: face.regular, fontSize: 14, lineHeight: 20, color: colors.onBackgroundSubtle, letterSpacing: -0.3 },
  more: { minHeight: 52, alignItems: "center", justifyContent: "center" },
  action: { color: colors.accent, fontSize: 16, fontFamily: face.medium },
});
