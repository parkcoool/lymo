function errorCode(error: unknown) {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  return typeof error.code === "string" ? error.code.split("/").at(-1) : undefined;
}

/** Only idempotent operations may use this policy. Auth failures are handled separately. */
export function retryTransient(failureCount: number, error: Error) {
  return failureCount === 0 &&
    ["unavailable", "deadline-exceeded", "aborted", "internal"].includes(errorCode(error) ?? "");
}

// Play Integrity checks are quota-limited. Coalesce simultaneous failures and
// never replay a request after the anonymous identity changes.
export function createCallableRecovery(
  currentUid: () => string | undefined,
  refresh: (uid: string) => Promise<void>
) {
  let refreshing: { uid: string; promise: Promise<boolean> } | undefined;
  let lastRefresh: { uid: string; at: number; succeeded: boolean } | undefined;

  async function tryRefresh(uid: string) {
    let succeeded = false;
    try {
      await refresh(uid);
      succeeded = true;
    } catch {
      // Keep the callable's error code and throttle failed Play Integrity checks too.
    }
    lastRefresh = { uid, at: Date.now(), succeeded };
    refreshing = undefined;
    return succeeded;
  }

  return async function invoke<T>(call: () => Promise<T>, signal?: AbortSignal, ownerUid?: string): Promise<T> {
    const uid = currentUid();
    if (ownerUid !== undefined && (!ownerUid || uid !== ownerUid)) {
      throw new Error("로그인 상태가 바뀌었어요. 다시 시도해주세요.");
    }
    const previousRefresh = lastRefresh;
    try {
      return await call();
    } catch (error) {
      if (errorCode(error) !== "unauthenticated" || !uid || signal?.aborted || currentUid() !== uid) {
        throw error;
      }
      if (!refreshing && lastRefresh?.uid === uid && Date.now() - lastRefresh.at < 30_000) {
        // Another call may have completed a refresh while this request was in flight.
        if (previousRefresh === lastRefresh || !lastRefresh.succeeded) throw error;
      } else {
        refreshing ??= { uid, promise: Promise.resolve().then(() => tryRefresh(uid)) };
        if (refreshing.uid !== uid || !await refreshing.promise) throw error;
      }
      if (signal?.aborted || currentUid() !== uid) throw error;
      return call();
    }
  };
}
