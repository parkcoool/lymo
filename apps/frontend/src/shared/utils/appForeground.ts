import { AppState } from "react-native";

export function isAppInForeground() {
  return AppState.currentState === "active";
}

export function subscribeToAppState(listener: () => void) {
  const subscription = AppState.addEventListener("change", listener);
  return () => subscription.remove();
}

export async function runWhenForeground<T>(signal: AbortSignal, start: () => Promise<T>) {
  while (!isAppInForeground() && !signal.aborted) {
    await new Promise<void>((resolve) => {
      const resume = () => {
        unsubscribe();
        signal.removeEventListener("abort", resume);
        resolve();
      };
      const unsubscribe = subscribeToAppState(() => {
        if (isAppInForeground()) resume();
      });
      signal.addEventListener("abort", resume, { once: true });
      if (isAppInForeground() || signal.aborted) resume();
    });
  }

  if (signal.aborted) throw new Error("대기 중인 요청이 취소되었어요.");
  return start();
}
