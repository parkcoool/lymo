import { useCallback, useEffect, useRef, useState } from "react";
import type { FlatList, ViewToken } from "react-native";

type Opening = "waiting" | "readable" | "none";
const WAIT_FOR_OPENING_MS = 10_000;
const READ_OPENING_MS = 5_000;

export default function useTracking<Item>(activeIndex: number, opening: Opening = "none") {
  const listRef = useRef<FlatList<Item>>(null);
  const [tracking, setTracking] = useState(false);
  // A new track/language mounts a new player. Never interrupt an existing
  // playback session for later generation updates or a retry.
  const [hold, setHold] = useState<"opening" | "details" | null>(opening === "none" ? null : "opening");
  const waiting = opening === "waiting";
  const following = tracking && !hold;
  useEffect(() => {
    if (hold !== "opening") return;
    const timer = setTimeout(() => setHold(null), waiting ? WAIT_FOR_OPENING_MS : READ_OPENING_MS);
    return () => clearTimeout(timer);
  }, [hold, waiting]);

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

  const isVisible = activeIndex >= visible.first && activeIndex <= visible.last;
  useEffect(() => {
    if (tracking || !isVisible) return;
    const timer = setTimeout(() => setTracking(true), 700);
    return () => clearTimeout(timer);
  }, [isVisible, tracking]);

  const handleExpand = () => {
    if (hold === "opening") setHold("details");
  };
  const handleMoveToCurrent = () => {
    setHold(null);
    setTracking(true);
  };
  const handleDrag = () => {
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
    handleExpand,
    showMoveToCurrent: !following && activeIndex >= 0 && !isVisible,
    currentIsAbove: activeIndex < visible.first,
  };
}
