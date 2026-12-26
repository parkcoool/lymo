import { useEffect, useRef } from "react";

import { useSettingStore } from "@/entities/setting/models/settingStore";
import getNewSyncValue from "@/entities/setting/utils/getNewSyncValue";
import { feedback } from "@/shared/utils/feedback";

export default function useSyncControl(trackId?: string) {
  const { setting, updateSetting } = useSettingStore();
  const intervalRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const value = trackId ? setting.sync.get(trackId) ?? 0 : 0;

  useEffect(() => {
    return () => {
      clearInterval(intervalRef.current);
      intervalRef.current = undefined;
    };
  }, [trackId]);

  const stopInterval = () => {
    clearInterval(intervalRef.current);
    intervalRef.current = undefined;
  };

  const setSync = (update: (value: number) => number) => {
    if (!trackId) return;
    updateSetting((previous) => {
      const current = previous.sync.get(trackId) ?? 0;
      const rounded = Math.round(update(current) / 100) * 100;
      if (rounded === current) return previous;

      const sync = new Map(previous.sync);
      if (rounded === 0) sync.delete(trackId);
      else sync.set(trackId, rounded);
      return { ...previous, sync };
    });
    feedback("tick");
  };

  const move = (direction: -1 | 1) => setSync((current) => getNewSyncValue(current, direction));
  const startRepeating = (direction: -1 | 1) => {
    stopInterval();
    move(direction);
    intervalRef.current = setInterval(() => move(direction), 100);
  };

  return {
    value,
    handlers: {
      onValueChange: (value: number) => setSync(() => value),
      onMinusPress: () => move(-1),
      onPlusPress: () => move(1),
      onMinusLongPress: () => startRepeating(-1),
      onPlusLongPress: () => startRepeating(1),
      onPressOut: stopInterval,
      onReset: () => setSync(() => 0),
    },
  };
}
