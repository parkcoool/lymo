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
  const request = useRef(0);
  const cancelJump = useCallback(() => {
    request.current++;
    clearTimeout(retryTimer.current);
  }, []);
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
    cancelJump();
    const id = request.current;
    const align = (attempt: number) => {
      if (request.current !== id) return;
      const list = listRef.current;
      if (list && list.getLayout(index)) {
        // Stay just inside the first row's padding when pinning it to the
        // top. A fractional pixel of the previous row can change the bookmark.
        void list.scrollToIndex({ index, viewPosition, viewOffset: viewPosition === 0 ? 1 : 0, animated });
        // FlashList estimates the height of a newly inserted paragraph.
        // Reapply once after measurement, unless a drag or a jump supersedes it.
        if (viewPosition === 0 && attempt < 4) retryTimer.current = setTimeout(() => align(4), 280);
      } else if (attempt < 4) {
        retryTimer.current = setTimeout(() => align(attempt + 1), 80);
      }
    };
    align(0);
    return () => {
      if (request.current === id) cancelJump();
    };
  }, [cancelJump, lineIndices]);

  // An updated story can replace the array while keeping exactly the same
  // rows. Only invalidate measurements if the mapping itself changed.
  const layoutKey = lineIndices?.join(",");
  useEffect(() => cancelJump, [cancelJump, layoutKey]);

  // A playback tick can cancel its own retry, never a later manual jump.
  useEffect(() => {
    if (following) return jumpToLine(activeIndex);
  }, [activeIndex, following, jumpToLine]);

  // A viewability report belongs to the layout in which it was measured.
  // Keep the logical line until FlashList reports a new range, even if the
  // user switches the notes back on before that first report arrives.
  const visibleAnchor = topNote >= 0 ? topNote : last >= 0 ? first : -1;
  const priorLayout = useRef({ lineIndices, line: visibleAnchor, visibleRows });
  useEffect(() => {
    const previous = priorLayout.current;
    const line = previous.line;
    const changed = previous.lineIndices !== lineIndices;
    const measured = visibleRows !== previous.visibleRows && visibleAnchor >= 0;
    priorLayout.current = { lineIndices, visibleRows, line: measured ? visibleAnchor : line };
    const list = listRef.current;
    if (!changed || !list || following || !lineIndices || !previous.lineIndices) return;
    if (line < 0 || line >= previous.lineIndices.length || line >= lineIndices.length) return;
    if (lineIndices[line] === previous.lineIndices[line]) return;
    // The hero may still be visible when the first lyric appears.
    if (list.getAbsoluteLastScrollOffset() < list.getFirstItemOffset()) return;
    // Native anchoring can lose the viewport entirely when the old first
    // item is deleted, even if the deleted note was just above the screen.
    jumpToLine(line, false, 0);
  }, [following, jumpToLine, lineIndices, visibleAnchor, visibleRows]);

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
    // A fresh object also restarts the 700ms delay after an early cancellation.
    setDrag({ touching: contact.current });
    setHold(null);
    setTracking(false);
    cancelJump();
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
