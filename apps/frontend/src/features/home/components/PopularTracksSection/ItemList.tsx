import { Link } from "expo-router";
import { FlatList, ScrollView } from "react-native";

import { useUserStore } from "@/entities/auth/model/userStore";
import usePopularTracksQuery from "@/entities/home/hooks/usePopularTracksQuery";
import NormalTrack from "@/entities/home/ui/NormalTrack";

import TrackListStatus from "../TrackListStatus";

import Fallback from "./Fallback";
import { styles } from "./styles";

export default function ItemList() {
  const { user, authError, retryAuth } = useUserStore();
  const { data: popularTracks, isError, refetch } = usePopularTracksQuery(!!user);

  if (!user && authError) {
    return <TrackListStatus message="로그인에 실패했어요." onRetry={retryAuth} />;
  }
  if (isError && !popularTracks?.length) {
    return <TrackListStatus message="곡 목록을 불러오지 못했어요." onRetry={() => void refetch()} />;
  }
  if (!user || !popularTracks) return <Fallback />;
  if (popularTracks.length === 0) return <TrackListStatus message="표시할 곡이 없어요." />;

  // 4개 행으로 열 우선 정렬
  const numRows = 4;
  const numCols = Math.max(Math.ceil(popularTracks.length / numRows), 2);
  const reorderedTracks = [];

  for (let col = 0; col < numCols; col++) {
    for (let row = 0; row < numRows; row++) {
      const index = row * numCols + col;
      if (index < popularTracks.length) {
        reorderedTracks.push(popularTracks[index]);
      }
    }
  }

  return (
    <ScrollView horizontal directionalLockEnabled={true} alwaysBounceVertical={false}>
      <FlatList
        style={styles.sectionContent}
        contentContainerStyle={styles.sectionContentContainer}
        columnWrapperStyle={styles.sectionContentWrapper}
        key={popularTracks.length}
        numColumns={numCols}
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        data={reorderedTracks}
        keyExtractor={(item) => item.id}
        renderItem={({ item: track }) => (
          <Link href={{ pathname: "/player", params: { trackId: track.id } }} key={track.id} asChild>
            <NormalTrack title={track.title} artists={track.artists} albumArt={track.albumArt} />
          </Link>
        )}
      />
    </ScrollView>
  );
}
