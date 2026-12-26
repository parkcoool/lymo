import type { SetFavoriteInput, SetFavoriteOutput } from "@lymo/schemas/functions";
import { useMutation, useMutationState, useQuery } from "@tanstack/react-query";
import { Text, TouchableOpacity } from "react-native";

import { retryTransient } from "@/core/callableRecovery";
import { userMutation } from "@/core/functions";
import { localActivity } from "@/entities/activity/activityStore";
import { useUserStore } from "@/entities/auth/model/userStore";
import updateCachedStoryStats from "@/entities/story/utils/updateCachedStoryStats";
import Glyph from "@/shared/components/Glyph";
import { showMessage } from "@/shared/components/Prompt";
import { colors } from "@/shared/constants/colors";
import { feedback } from "@/shared/utils/feedback";

import getFavorite from "../../apis/getFavorite";

import { favoriteMutationKey, reconcileFavorite } from "./favoriteMutation";
import { styles } from "./styles";

const setFavorite = userMutation<SetFavoriteInput, SetFavoriteOutput>("setFavorite");

interface FavoriteProps {
  storyId: string;
  favoriteCount: number;
}

export default function Favorite({ storyId, favoriteCount }: FavoriteProps) {
  const { user } = useUserStore();
  const { data: favorite, error, refetch } = useQuery({
    queryKey: ["favorite", storyId, user?.uid] as const,
    queryFn: getFavorite,
    retry: retryTransient,
    enabled: !!user,
    staleTime: 30_000,
  });
  const identity = favoriteMutationKey(storyId, user?.uid);
  const { mutate } = useMutation({
    ...identity,
    mutationFn: setFavorite,
    onSettled: (_result, _error, { uid }, _context, { client }) => {
      void client.invalidateQueries({ queryKey: ["favorite-page", uid] });
    },
    retry: retryTransient,
    onSuccess: async (result, { uid, input: { storyId } }, _context, { client }) => {
      if (result.favorite) localActivity("like");
      const queryKey = ["favorite", storyId, uid];
      await client.cancelQueries({ queryKey, exact: true });
      client.setQueryData(queryKey, result.favorite);
      updateCachedStoryStats(client, storyId, { favoriteCount: result.favoriteCount });
      void client.invalidateQueries({ queryKey: ["popular-tracks"] });
    },
    onError: async (_error, { uid, input }, _context, { client }) => {
      const result = await reconcileFavorite(client, input.storyId, uid, input.favorite);
      if (result === "confirmed" && input.favorite) localActivity("like");
      if (result === "failed") showMessage("좋아요를 저장하지 못했어요.", "잠시 후 다시 시도해주세요.");
      if (result === "unknown") showMessage("좋아요 저장 여부를 확인하지 못했어요.", "연결되면 상태를 다시 확인해주세요.");
    },
  });

  const pending = useMutationState({
    filters: { mutationKey: identity.mutationKey, exact: true, status: "pending" },
    select: (mutation) => (mutation.state.variables as Parameters<typeof setFavorite>[0]).input.favorite,
  });
  const pendingHere = pending.length > 0;
  const selected = pending.at(-1) ?? favorite;
  const count = selected === favorite ? favoriteCount : Math.max(0, favoriteCount + (selected ? 1 : -1));
  const disabled = pendingHere || !user || (favorite === undefined && !error);
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={error ? "좋아요 상태 다시 불러오기" : selected ? "좋아요 취소" : "좋아요"}
      accessibilityState={{ disabled, busy: pendingHere, selected }}
      style={styles.statContent}
      onPress={() => {
        if (error) void refetch();
        else if (user) {
          feedback(favorite ? "remove" : "save");
          mutate({ uid: user.uid, input: { storyId, favorite: !favorite } });
        }
      }}
      disabled={disabled}
    >
      <Glyph name={error ? "sync" : "heart"} solid={!error && selected} size={25}
        color={selected ? colors.accent : colors.onBackground} />
      {count > 0 && <Text style={styles.statText} numberOfLines={1}>{count.toLocaleString()}</Text>}
    </TouchableOpacity>
  );
}
