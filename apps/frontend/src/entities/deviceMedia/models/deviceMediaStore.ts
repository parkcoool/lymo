import { createContext, createElement, useContext, useMemo, useCallback, useState, type ReactNode } from "react";

import type { DeviceMedia } from "@/shared/types/DeviceMedia";

interface DeviceMediaContextValues {
  deviceMedia: DeviceMedia | null;
  observing: boolean;
  observationError: boolean;
  observationAttempt: number;
  setData: (deviceMedia: DeviceMedia | null) => void;
  setObserving: (observing: boolean) => void;
  setObservationError: (failed: boolean) => void;
  retryObservation: () => void;
}

const DeviceMediaContext = createContext<DeviceMediaContextValues | null>(null);

function useDeviceMediaStore() {
  const state = useContext(DeviceMediaContext);
  if (!state) throw new Error("DeviceMediaProvider가 필요합니다.");
  return state;
}

function DeviceMediaProvider({ children }: { children: ReactNode }) {
  const [deviceMedia, setData] = useState<DeviceMedia | null>(null);
  const [observing, setObserving] = useState(true);
  const [observationError, setObservationError] = useState(false);
  const [observationAttempt, setObservationAttempt] = useState(0);

  const retryObservation = useCallback(() => {
    setObservationError(false);
    setObservationAttempt((attempt) => attempt + 1);
  }, []);

  const value = useMemo(() => ({
    deviceMedia, observing, observationError, observationAttempt, setData,
    setObserving, setObservationError, retryObservation,
  }), [deviceMedia, observing, observationError, observationAttempt, retryObservation]);
  return createElement(DeviceMediaContext.Provider, { value }, children);
}

export { DeviceMediaProvider, useDeviceMediaStore };
