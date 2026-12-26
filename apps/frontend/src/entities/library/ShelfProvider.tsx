import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";

import { useUserStore } from "@/entities/auth/model/userStore";

import { createShelfStore } from "./shelfStore";

const ShelfContext = createContext<ReturnType<typeof createShelfStore> | null>(null);

export function ShelfProvider({ children }: { children: ReactNode }) {
  const uid = useUserStore().user?.uid;
  const store = useMemo(() => createShelfStore(uid, AsyncStorage), [uid]);
  useEffect(() => store.mount(), [store]);
  return <ShelfContext.Provider value={store}>{children}</ShelfContext.Provider>;
}

export function useShelf() {
  const store = useContext(ShelfContext);
  if (!store) throw new Error("보관함을 준비하지 못했어요.");
  const state = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  return { ...state, retry: store.retry, resetCorrupt: store.resetCorrupt, dispatch: store.dispatch };
}
