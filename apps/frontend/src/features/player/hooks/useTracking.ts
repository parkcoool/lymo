import type { FlashListRef } from "@shopify/flash-list";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ViewToken } from "react-native";

import usePlayerQueriesEnabled from "@/shared/hooks/usePlayerQueriesEnabled";
import useWindowFocus from "@/shared/hooks/useWindowFocus";

import type { ReaderItem } from "../utils/readerItems";

type Opening = "lookup" | "waiting" | "readable" | "unavailable" | "none";
const WAIT_FOR_OPENING_MS = 10_000;
const READ_OPENING_MS = 5_000;

export default function useTracking(activeIndex: number, opening: Opening = "none", covered = false,
  walkthrough = false, lineIndices?: readonly number[], autoFollow?: boolean, playing = true) {
  const focused = useWindowFocus();
  const active = usePlayerQueriesEnabled() && focused && !covered;
  const listRef = useRef<FlashListRef<ReaderItem>>(null);
  const [tracking, setTracking] = useState(false);
  // A new track/language mounts a new player. Never interrupt an existing
  // playback session for later generation updates or a retry.
  const waiting = opening === "waiting" || opening === "lookup";
  const loadingSaved = useRef(opening === "lookup");
  const [hold, setHold] = useState<"opening" | "details" | null>(
    waiting || opening === "readable" ? "opening" : null
  );
  const following = tracking && !hold && active;
  const remaining = useRef<{ waiting: boolean; ms: number } | undefined>(undefined);
  useEffect(() => {
    if (hold !== "opening") return;
    const existing = loadingSaved.current && opening === "none";
    loadingSaved.current = opening === "lookup";
    if (opening === "unavailable" || existing) {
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
  }, [active, hold, opening, waiting]);

  const [visibleRows, setVisibleRows] = useState<number[]>([]);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const scrollTarget = useRef(-1);
  // A removed note has no key for FlashList to retain. Remember its lyric
  // through the inverse change until the reader moves somewhere else.
  const hiddenNote = useRef<number | undefined>(undefined);

  const handleViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: ViewToken<ReaderItem>[] }) => {
    const rows = viewableItems.flatMap(({ index }) => index === null ? [] : [index]);
    setVisibleRows(old => rows.length === old.length && rows.every((row, i) => old[i] === row) ? old : rows);
  }, []);

  // FlashList reports row numbers only when the range changes. Re-map the
  // same rows locally when notes appear or disappear. Forcing a synchronous
  // re-measure can ask the list for layouts it has already discarded.
  const firstRow = visibleRows.length ? Math.min(...visibleRows) : -1;
  const visibleLines = lineIndices
    ? visibleRows.map(index => lineIndices.indexOf(index)).filter(line => line >= 0) : visibleRows;
  const topNote = firstRow >= 0 && lineIndices && !lineIndices.includes(firstRow)
    ? lineIndices.indexOf(firstRow + 1) : -1;
  const first = visibleLines.length ? Math.min(...visibleLines) : Math.max(0, topNote);
  const last = visibleLines.length ? Math.max(...visibleLines) : -1;

  // FlashList measures variable-height lines and resolves distant targets itself.
  // On the very first frame the list can still be waiting for a measured viewport.
  const jumpToLine = useCallback((line: number, animated = true, viewPosition = 0.3) => {
    const index = lineIndices ? lineIndices[line] : line;
    if (index === undefined || index < 0) return;
    clearTimeout(retryTimer.current);
    hiddenNote.current = undefined;
    scrollTarget.current = index;
    const align = (attempt: number) => {
      if (scrollTarget.current !== index) return;
      const list = listRef.current;
      if (list && list.getLayout(index)) {
        // Stay just inside the first row's padding when pinning it to the
        // top. A fractional pixel of the previous row can change the bookmark.
        void list.scrollToIndex({ index, viewPosition, viewOffset: viewPosition === 0 ? 1 : 0, animated });
      } else if (attempt < 4) {
        retryTimer.current = setTimeout(() => align(attempt + 1), 80);
      }
    };
    align(0);
  }, [lineIndices]);

  const scrollToActive = useCallback(() => {
    jumpToLine(activeIndex);
  }, [activeIndex, jumpToLine]);

  useEffect(() => {
    if (following) scrollToActive();
    return () => {
      scrollTarget.current = -1;
      clearTimeout(retryTimer.current);
    };
  }, [following, scrollToActive]);

  const priorLayout = useRef({ lineIndices, topNote });
  useEffect(() => {
    const previous = priorLayout.current;
    priorLayout.current = { lineIndices, topNote };
    const list = listRef.current;
    if (!list || !lineIndices) return;
    const restore = hiddenNote.current;
    if (previous.lineIndices === lineIndices) {
      // Mouse, keyboard and accessibility scrolling need not begin a drag.
      if (restore !== undefined && (restore < first || restore > last)) hiddenNote.current = undefined;
      return;
    }
    if (!following && restore !== undefined && restore < lineIndices.length &&
      lineIndices[restore] > (restore === 0 ? 0 : lineIndices[restore - 1] + 1)) {
      // Rounding at a row boundary sometimes leaves a pixel of the previous
      // row on screen. Preserving that key would insert the entire note below it.
      jumpToLine(restore, false, 0);
      return;
    }
    const line = previous.topNote;
    // If the first visible key itself was removed, anchor to its lyric.
    // Leave a still-visible title or overview alone.
    if (!following && line >= 0 && line < lineIndices.length &&
      lineIndices[line] === (line === 0 ? 0 : lineIndices[line - 1] + 1) &&
      (line > 0 || list.getAbsoluteLastScrollOffset() >= list.getFirstItemOffset())) {
      jumpToLine(line, false, 0);
      hiddenNote.current = line;
    }
  }, [first, following, jumpToLine, last, lineIndices, topNote]);

  // A plain tap must neither restart the first follow delay nor scroll a
  // second time. Only an actual drag can pause automatic tracking.
  const contact = useRef(false);
  // A drag and the native contact may arrive in either order. Keep the
  // drag until release or the end of a quiet period without contact.
  const [drag, setDrag] = useState<{ touching: boolean } | null>(null);
  const handleContactStart = useCallback(() => {
    contact.current = true;
    setDrag(current => current && !current.touching ? { touching: true } : current);
  }, []);
  const handleContactEnd = useCallback(() => {
    contact.current = false;
    setDrag(null);
  }, []);
  useEffect(() => {
    if (!active) handleContactEnd();
  }, [active, handleContactEnd]);
  const userScrolled = useRef(false);
  const hasCurrent = activeIndex >= 0;
  const isVisible = activeIndex >= first && activeIndex <= last;
  useEffect(() => {
    // The first visible page may be far from the current line on a mid-song
    // launch. Only hold there if the listener has actually browsed away.
    const start = !userScrolled.current;
    // Align once even if a song opens paused. After the reader drags,
    // preserve the viewport until playback resumes or they choose to follow.
    if (tracking || !hasCurrent || !active || drag?.touching) return;
    if (!start && (!isVisible || !playing)) return;
    const timer = setTimeout(() => {
      setDrag(null);
      setTracking(true);
    }, start && walkthrough ? (isVisible ? 3400 : 1500) : 700);
    return () => clearTimeout(timer);
  }, [active, drag, isVisible, tracking, walkthrough, hasCurrent, playing]);

  const handleExpand = () => {
    if (hold === "opening") setHold("details");
  };
  const handleMoveToCurrent = useCallback(() => {
    setDrag(null);
    setHold(null);
    setTracking(true);
  }, []);
  const previousFollow = useRef(autoFollow);
  useEffect(() => {
    // Only a deliberate off -> on transition overrides manual browsing.
    if (previousFollow.current === false && autoFollow) handleMoveToCurrent();
    previousFollow.current = autoFollow;
  }, [autoFollow, handleMoveToCurrent]);
  const handleDrag = () => {
    userScrolled.current = true;
    hiddenNote.current = undefined;
    // A fresh object also restarts the 700ms delay after an early cancellation.
    setDrag({ touching: contact.current });
    setHold(null);
    setTracking(false);
    scrollTarget.current = -1;
    clearTimeout(retryTimer.current);
  };

  return {
    listRef,
    jumpToLine,
    firstVisible: last >= 0 ? first : undefined,
    following,
    handleViewableItemsChanged,
    handleMoveToCurrent,
    handleDrag,
    handleContactStart,
    handleContactEnd,
    handleExpand,
    showMoveToCurrent: !following && activeIndex >= 0 && !isVisible,
    currentIsAbove: activeIndex < first,
  };
}
