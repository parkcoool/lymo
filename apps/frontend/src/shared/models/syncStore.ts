import { createContext, createElement, useContext, useMemo, useState, ReactNode } from "react";

interface SyncContextStates {
  /**
   * 기기 미디어와의 동기화 상태
   */
  isSynced: boolean;
}

interface SyncContextActions {
  /**
   * 기기 미디어와의 동기화 상태를 설정합니다.
   * @param isSynced 기기 미디어와의 동기화 상태
   */
  setIsSynced: (isSynced: boolean) => void;
}

type SyncContextValues = SyncContextStates & SyncContextActions;

const SyncContext = createContext<SyncContextValues | null>(null);

function useSyncStore() {
  const state = useContext(SyncContext);
  if (!state) throw new Error("SyncProvider가 필요합니다.");
  return state;
}

function SyncProvider({ children }: { children: ReactNode }) {
  const [isSynced, setIsSynced] = useState(false);

  const value = useMemo(() => ({
    isSynced, setIsSynced,
  }), [isSynced]);
  return createElement(SyncContext.Provider, { value }, children);
}

export { SyncProvider, useSyncStore };
