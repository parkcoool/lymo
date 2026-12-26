import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import type { SetFavoriteInput, SetFavoriteOutput } from "@lymo/schemas/functions";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Alert, Text, TouchableOpacity } from "react-native";

import { retryTransient } from "@/core/callableRecovery";
import { callable } from "@/core/functions";
import { useUserStore } from "@/entities/auth/model/userStore";
import updateCachedStoryStats from "@/entities/story/utils/updateCachedStoryStats";

import getFavorite from "../../apis/getFavorite";

import { styles } from "./styles";

const setFavorite = callable<SetFavoriteInput, SetFavoriteOutput>("setFavorite");

interface FavoriteProps {
  storyId: string;
  favoriteCount: number;
}

export default function Favorite({ storyId, favoriteCount }: FavoriteProps) {
  const { user } = useUserStore();
  const queryKey = ["favorite", storyId, user?.uid];
  const { data: favorite, error, refetch } = useQuery({
    queryKey,
    queryFn: () => getFavorite({ storyId }),
    enabled: !!user,
  });
  const { mutate, isPending, variables } = useMutation({
    mutationFn: async (favorite: boolean) => (await setFavorite({ storyId, favorite })).data,
    retry: retryTransient,
    onSuccess: async (result, _input, _context, { client }) => {
      await client.cancelQueries({ queryKey, exact: true });
      client.setQueryData(queryKey, result.favorite);
      updateCachedStoryStats(client, storyId, { favoriteCount: result.favoriteCount });
      void client.invalidateQueries({ queryKey: ["popular-tracks"] });
    },
    onError: (_error, _input, _context, { client }) => {
      void client.invalidateQueries({ queryKey, exact: true });
      Alert.alert("좋아요를 저장하지 못했어요.", "잠시 후 다시 시도해주세요.");
    },
  });

  const selected = isPending ? variables : favorite;
  const count = selected === favorite ? favoriteCount : Math.max(0, favoriteCount + (selected ? 1 : -1));
  const disabled = isPending || !user || (favorite === undefined && !error);
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={error ? "좋아요 상태 다시 불러오기" : selected ? "좋아요 취소" : "좋아요"}
      accessibilityState={{ disabled, busy: isPending, selected }}
      style={styles.statContent}
      onPress={() => error ? void refetch() : mutate(!favorite)}
      disabled={disabled}
    >
      <MaterialIcons
        name={error ? "refresh" : selected ? "favorite" : "favorite-border"}
        size={20}
        style={selected ? styles.filledFavoriteIcon : styles.statIcon}
      />
      <Text style={styles.statText} numberOfLines={1}>{`${count.toLocaleString()}개`}</Text>
    </TouchableOpacity>
  );
}
