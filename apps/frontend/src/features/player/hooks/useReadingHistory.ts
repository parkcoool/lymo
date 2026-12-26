import { useEffect, useRef, useState } from "react";

import { visitKey, type AlbumCard } from "@/entities/library/shelf";
import { useShelf } from "@/entities/library/ShelfProvider";
import usePlayerQueriesEnabled from "@/shared/hooks/usePlayerQueriesEnabled";

export default function useReadingHistory(card: AlbumCard | undefined, line: number | null | undefined, pending: boolean) {
  const { ready, dispatch, shelf: { remember } } = useShelf();
  const foreground = usePlayerQueriesEnabled();
  const [viewedAt] = useState(() => Date.now());
  const key = card ? visitKey(card) : undefined;
  const registered = useRef<{ key: string; pending: boolean; dispatch: typeof dispatch } | null>(null);
  const position = useRef<number | null | undefined>(undefined);
  const savedPosition = useRef<number | null | undefined>(undefined);
  const active = ready && foreground && remember;

  useEffect(() => {
    if (!active || !key || !card) return;
    const current = registered.current;
    if (current?.key === key && current.dispatch === dispatch && current.pending === pending) return;
    registered.current = { key, pending, dispatch };
    dispatch({ type: "open", visit: { ...card, viewedAt, pending } });
  }, [active, card, dispatch, key, pending, viewedAt]);

  // Keep the last stable viewport, including a final drag immediately before
  // leaving. Never write on every playback tick or re-create a cleared visit.
  useEffect(() => {
    if (!active || !key) return;
    return () => {
      if (position.current !== undefined && position.current !== savedPosition.current) {
        dispatch({ type: "position", viewedAt, key, line: position.current });
      }
      position.current = undefined;
      savedPosition.current = undefined;
    };
  }, [active, dispatch, key, viewedAt]);
  useEffect(() => {
    if (!active || !key || line === undefined || (line !== null && line < 0)) return;
    position.current = line;
    if (line === savedPosition.current) return;
    const timeout = setTimeout(() => {
      savedPosition.current = line;
      dispatch({ type: "position", key, line, viewedAt });
    }, 700);
    return () => clearTimeout(timeout);
  }, [active, dispatch, key, line, viewedAt]);
}
