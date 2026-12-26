import { useCallback, useEffect, useRef, useState } from "react";
import type { FlatList, ViewToken } from "react-native";

import usePlayerQueriesEnabled from "@/shared/hooks/usePlayerQueriesEnabled";

import usePlayerWindowFocus from "./usePlayerWindowFocus";

type Opening = "waiting" | "readable" | "unavailable" | "none";
const WAIT_FOR_OPENING_MS = 10_000;
const READ_OPENING_MS = 5_000;
const DRAG_IDLE_MS = 3_000;

export default function useTracking<Item>(activeIndex: number, opening: Opening = "none", covered = false) {
  const focused = usePlayerWindowFocus();
  const active = usePlayerQueriesEnabled() && focused && !covered;
  const listRef = useRef<FlatList<Item>>(null);
  const [tracking, setTracking] = useState(false);
  // A new track/language mounts a new player. Never interrupt an existing
  // playback session for later generation updates or a retry.
  const waiting = opening === "waiting";
  const unavailable = opening === "unavailable";
  const [hold, setHold] = useState<"opening" | "details" | null>(
    waiting || opening === "readable" ? "opening" : null
  );
  const following = tracking && !hold && active;
  const remaining = useRef<{ waiting: boolean; ms: number } | undefined>(undefined);
  useEffect(() => {
    if (hold !== "opening") return;
    if (unavailable) {
      setHold(null);
      return;
    }
    if (!active) return;
    // Time spent in another app or behind a settings screen isn't reading time.
    const ms = remaining.current?.waiting === waiting
      ? remaining.current.ms
      : waiting ? WAIT_FOR_OPENING_MS : READ_OPENING_MS;
    const started = performance.now();
    const timer = setTimeout(() => setHold(null), ms);
    return () => {
      clearTimeout(timer);
      remaining.current = { waiting, ms: Math.max(0, ms - (performance.now() - started)) };
    };
  }, [active, hold, unavailable, waiting]);

  const [visible, setVisible] = useState({ first: 0, last: -1 });
  const retryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const scrollTarget = useRef(-1);
  const retryCount = useRef(0);

  const handleViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const indices = viewableItems.flatMap(({ index }) => index === null ? [] : [index]);
    const first = indices[0] ?? 0;
    const last = indices.at(-1) ?? -1;
    setVisible((old) => old.first === first && old.last === last ? old : { first, last });
  }, []);

  const handleScrollToIndexFailed = useCallback(
    ({ index, averageItemLength }: { index: number; averageItemLength: number }) => {
      if (scrollTarget.current !== index || retryCount.current >= 4) return;
      retryCount.current++;
      listRef.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
      clearTimeout(retryTimer.current);
      retryTimer.current = setTimeout(() => {
        if (scrollTarget.current === index) {
          listRef.current?.scrollToIndex({ index, viewPosition: 0.3, animated: true });
        }
      }, 120);
    },
    []
  );

  const scrollToActive = useCallback(() => {
    if (activeIndex < 0) return;
    clearTimeout(retryTimer.current);
    scrollTarget.current = activeIndex;
    retryCount.current = 0;
    listRef.current?.scrollToIndex({ index: activeIndex, viewPosition: 0.3, animated: true });
  }, [activeIndex]);

  useEffect(() => {
    if (following) scrollToActive();
    return () => {
      scrollTarget.current = -1;
      clearTimeout(retryTimer.current);
    };
  }, [following, scrollToActive]);

  const [dragging, setDragging] = useState(false);
  const dragTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const handleDragEnd = useCallback(() => {
    clearTimeout(dragTimer.current);
    setDragging(false);
  }, []);
  // Android may swallow ACTION_CANCEL after a native drag has started.
  // Rearm only during a drag. A missing end event cannot latch follow off.
  const watchDrag = useCallback(() => {
    clearTimeout(dragTimer.current);
    dragTimer.current = setTimeout(handleDragEnd, DRAG_IDLE_MS);
  }, [handleDragEnd]);
  useEffect(() => {
    if (!active) handleDragEnd();
    return () => clearTimeout(dragTimer.current);
  }, [active, handleDragEnd]);
  const isVisible = activeIndex >= visible.first && activeIndex <= visible.last;
  useEffect(() => {
    if (tracking || !isVisible || !active || dragging) return;
    const timer = setTimeout(() => setTracking(true), 700);
    return () => clearTimeout(timer);
  }, [active, dragging, isVisible, tracking]);

  const handleExpand = () => {
    if (hold === "opening") setHold("details");
  };
  const handleMoveToCurrent = () => {
    handleDragEnd();
    setHold(null);
    setTracking(true);
  };
  const handleDrag = () => {
    setDragging(true);
    watchDrag();
    setHold(null);
    setTracking(false);
    scrollTarget.current = -1;
    clearTimeout(retryTimer.current);
  };

  return {
    listRef,
    handleViewableItemsChanged,
    handleScrollToIndexFailed,
    handleMoveToCurrent,
    handleDrag,
    handleDragEnd,
    handleScroll: dragging ? watchDrag : undefined,
    handleExpand,
    showMoveToCurrent: !following && activeIndex >= 0 && !isVisible,
    currentIsAbove: activeIndex < visible.first,
  };
}
