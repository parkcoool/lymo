import { ERROR_CODES } from "@lymo/schemas/error";
import { doc, getDoc, getDocFromServer } from "@react-native-firebase/firestore";
import type { QueryFunctionContext } from "@tanstack/react-query";

import auth from "@/core/auth";
import firestore from "@/core/firestore";
import updateCachedStoryStats from "@/entities/story/utils/updateCachedStoryStats";
import KnownError from "@/shared/errors/KnownError";

type FavoriteKey = readonly ["favorite", string, string | undefined];

export default async function getFavorite({ client, queryKey, signal }: QueryFunctionContext<FavoriteKey>) {
  const [, storyId, userId] = queryKey;
  if (!userId || auth.currentUser?.uid !== userId) {
    throw new KnownError(ERROR_CODES.UNAUTHORIZED, "로그인이 필요합니다.");
  }

  const favoriteDoc = doc(firestore, "stories", storyId, "favorites", userId);
  const state = client.getQueryState<boolean>(queryKey);
  if (!state?.isInvalidated) {
    // A server-side mutation updates React Query, not Firestore's offline cache.
    const read = state?.data === undefined ? getDoc : getDocFromServer;
    return (await read(favoriteDoc)).exists();
  }

  // One cancellable query owns both reads after an uncertain write. Never
  // replace a confirmed total with an older offline document on a failed read.
  const [favorite, story] = await Promise.all([
    getDocFromServer(favoriteDoc),
    getDocFromServer(doc(firestore, "stories", storyId)),
  ]);
  const favoriteCount = story.data()?.stats?.favoriteCount;
  if (!Number.isSafeInteger(favoriteCount) || favoriteCount < 0) {
    throw new Error("좋아요 수를 확인하지 못했어요.");
  }
  if (!signal.aborted && auth.currentUser?.uid === userId) {
    updateCachedStoryStats(client, storyId, { favoriteCount });
  }
  return favorite.exists();
}
