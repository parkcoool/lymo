import { createContext, createElement, useContext, useMemo, ReactNode } from "react";

import useHandleSetting from "../hooks/useHandleSetting";

import type { Setting } from "./types";

interface SettingContextStates {
  /**
   * 앱 설정
   */
  setting: Setting;
  ready: boolean;
  loadError: boolean;
}

interface SettingContextActions {
  /**
   * 설정을 업데이트합니다.
   * @param setting 업데이트할 설정
   */
  retryLoad: () => void;
  updateSetting: React.Dispatch<React.SetStateAction<Setting>>;
}

type SettingContextValues = SettingContextStates & SettingContextActions;

const SettingContext = createContext<SettingContextValues | null>(null);

function useSettingStore() {
  const state = useContext(SettingContext);
  if (!state) throw new Error("SettingProvider가 필요합니다.");
  return state;
}

function SettingProvider({ children }: { children: ReactNode }) {
  const { setting, handleUpdateSetting, ready, loadError, retryLoad } = useHandleSetting();

  const value = useMemo(() => ({
    setting, ready, loadError, retryLoad, updateSetting: handleUpdateSetting,
  }), [setting, ready, loadError, retryLoad, handleUpdateSetting]);
  return createElement(SettingContext.Provider, { value }, children);
}

export { SettingProvider, useSettingStore };
