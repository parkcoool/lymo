import { Link } from "expo-router";
import { FlatList } from "react-native";

import { useUserStore } from "@/entities/auth/model/userStore";
import useNewTracksQuery from "@/entities/home/hooks/useNewTracksQuery";
import CompactTrack from "@/entities/home/ui/CompactTrack";

import TrackListStatus from "../TrackListStatus";

import Fallback from "./Fallback";
import { styles } from "./styles";

export default function ItemList() {
  const { user, authError, retryAuth } = useUserStore();
  const { data: newTracks, isError, refetch } = useNewTracksQuery(!!user);

  if (!user && authError) {
    return <TrackListStatus message="로그인에 실패했어요." onRetry={retryAuth} />;
  }
  if (isError && !newTracks?.length) {
    return <TrackListStatus message="곡 목록을 불러오지 못했어요." onRetry={() => void refetch()} />;
  }
  if (!user || !newTracks) return <Fallback />;
  if (newTracks.length === 0) return <TrackListStatus message="표시할 곡이 없어요." />;

  return (
    <FlatList
      contentContainerStyle={styles.sectionContent}
      horizontal
      data={newTracks}
      keyExtractor={(item) => item.id}
      renderItem={({ item: track }) => (
        <Link href={{ pathname: "/player", params: { trackId: track.id } }} key={track.id} asChild>
          <CompactTrack title={track.title} albumArt={track.albumArt} />
        </Link>
      )}
    />
  );
}
