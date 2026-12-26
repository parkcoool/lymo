/** A previous screen can still have a retry in flight after navigation. */
export function favoriteMutationKey(storyId: string, uid?: string) {
  const mutationKey = ["set-favorite", storyId, uid] as const;
  return { mutationKey, scope: { id: JSON.stringify(mutationKey) } };
}
