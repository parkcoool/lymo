import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

import { calendarDay, record, restoreWeek, type Activity, type Week } from "./week";

const KEY = "lymo-local-week-v1";
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
type State = Week & { loaded: boolean; failed: boolean };
let state: State = { loaded: false, failed: false, enabled: false, days: [] };
let pending = Promise.resolve();
let booting = false;
// Child screens can mount before the root reads the saved preference.
// Keep only bounded, anonymous counters in memory until consent is known.
const early: { event: Activity; day: number }[] = [];
const current = () => state;
const publish = (next: State) => {
  state = next;
  listeners.forEach(listener => listener());
};
function save(next: Week) {
  const snapshot = { ...next, loaded: true, failed: false };
  publish(snapshot);
  pending = pending.then(async () => {
    try {
      if (next.enabled) await AsyncStorage.setItem(KEY, JSON.stringify({ enabled: true, days: next.days }));
      else await AsyncStorage.removeItem(KEY);
    } catch {
      if (state === snapshot) publish({ ...snapshot, failed: true });
    }
  });
}

export function localActivity(event: Activity) {
  if (!state.loaded) {
    if (!state.failed && early.length < 32) early.push({ event, day: calendarDay() });
    return;
  }
  if (!state.enabled) return;
  const next = record(state, event, calendarDay());
  if (next !== state) save(next);
}

export function visit() {
  if (state.loaded) return localActivity("visit");
  if (booting) return;
  booting = true;
  early.push({ event: "visit", day: calendarDay() });
  void AsyncStorage.getItem(KEY).then(raw => {
    const day = calendarDay();
    const week = restoreWeek(raw, day);
    if (week.enabled) save(early
      .filter(item => item.day > day - 7 && item.day <= day)
      .sort((a, b) => a.day - b.day)
      .reduce<Week>((snapshot, item) => record(snapshot, item.event, item.day), week));
    else publish({ ...week, loaded: true, failed: false });
  }).catch(() => publish({ ...state, failed: true })).finally(() => {
    early.length = 0;
    booting = false;
  });
}

export function useLocalActivity() {
  const snapshot = useSyncExternalStore(subscribe, current);
  return {
    ...snapshot,
    change: (enabled: boolean) => {
      if (!state.loaded || enabled === state.enabled) return;
      save(record({ enabled, days: [] }, "visit", calendarDay()));
    },
    retry: () => {
      if (state.loaded) save({ enabled: state.enabled, days: state.days });
      else visit();
    },
    clear: () => {
      if (!booting) save({ enabled: false, days: [] });
    },
  };
}
