import { createElement, useCallback, useState, type ReactNode } from "react";
import { buildContext } from "react-simplikit";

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

const [DeviceMediaContextProvider, useDeviceMediaStore] = buildContext<DeviceMediaContextValues>(
  "DeviceMediaContext",
  {
    deviceMedia: null,
    observing: true,
    observationError: false,
    observationAttempt: 0,
    setData: () => {},
    setObserving: () => {},
    setObservationError: () => {},
    retryObservation: () => {},
  }
);

function DeviceMediaProvider({ children }: { children: ReactNode }) {
  const [deviceMedia, setData] = useState<DeviceMedia | null>(null);
  const [observing, setObserving] = useState(true);
  const [observationError, setObservationError] = useState(false);
  const [observationAttempt, setObservationAttempt] = useState(0);

  const retryObservation = useCallback(() => {
    setObservationError(false);
    setObservationAttempt((attempt) => attempt + 1);
  }, []);

  // eslint-disable-next-line react/no-children-prop
  return createElement(DeviceMediaContextProvider, {
    deviceMedia,
    observing,
    observationError,
    observationAttempt,
    setData,
    setObserving,
    setObservationError,
    retryObservation,
    children,
  });
}

export { DeviceMediaProvider, useDeviceMediaStore };
