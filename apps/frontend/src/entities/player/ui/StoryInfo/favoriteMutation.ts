import type { QueryClient } from "@tanstack/react-query";

/** A previous screen can still have a retry in flight after navigation. */
export function favoriteMutationKey(storyId: string, uid?: string) {
  const mutationKey = ["set-favorite", storyId, uid] as const;
  return { mutationKey, scope: { id: JSON.stringify(mutationKey) } };
}

// The write can have committed even when the network reports an error.
// A stale local value is never evidence that the user's choice was rejected.
export async function reconcileFavorite(
  client: QueryClient, storyId: string, uid: string, wanted: boolean
) {
  const filter = { queryKey: ["favorite", storyId, uid], exact: true };
  await client.invalidateQueries(filter);
  const query = client.getQueryCache().find<boolean>(filter);
  if (!query?.isActive()) return "inactive";
  const { status, isInvalidated, data } = query.state;
  if (status !== "success" || isInvalidated || typeof data !== "boolean") return "unknown";
  if (data !== wanted) return "failed";
  void client.invalidateQueries({ queryKey: ["popular-tracks"] });
  return "confirmed";
}
