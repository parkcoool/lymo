import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import usePlayerQueriesEnabled from "@/shared/hooks/usePlayerQueriesEnabled";
import useWindowFocus from "@/shared/hooks/useWindowFocus";

import { localActivity } from "./activityStore";
import { createReading } from "./reading";

const Reader = createContext<ReturnType<typeof createReading> | null>(null);

export function ReadingActivity({ children }: { children: ReactNode }) {
  const [reading] = useState(() => createReading(localActivity, () => performance.now()));
  const focused = useWindowFocus();
  const active = usePlayerQueriesEnabled() && focused;
  useLayoutEffect(() => {
    reading.active(active);
    return () => reading.active(false);
  }, [active, reading]);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // Strict Mode may immediately attach this reader again.
      void Promise.resolve().then(() => { if (!mounted.current) reading.close(); });
    };
  }, [reading]);
  return <Reader.Provider value={reading}>{children}</Reader.Provider>;
}

export function useRecognitionResult(result: "identified" | "unknown" | "lookupError" | undefined, errors: number) {
  const reading = useContext(Reader);
  const focused = useWindowFocus();
  const active = usePlayerQueriesEnabled() && focused;
  useEffect(() => {
    if (active && result) reading?.identify(result);
  }, [active, reading, result, errors]);
  return reading?.retryRecognition;
}

export function useRevealTranslation() {
  const reading = useContext(Reader);
  return () => reading?.present(false);
}

// A native Android modal takes focus from the activity below. Keep the same
// stopwatch running for our reading sheets while this route is in foreground.
export function useReadingSheet(readable: boolean) {
  const reading = useContext(Reader);
  const active = usePlayerQueriesEnabled();
  useLayoutEffect(() => {
    reading?.active(active, "sheet");
    return () => reading?.active(false, "sheet");
  }, [active, reading]);
  useEffect(() => {
    if (!reading || !readable || !active) return;
    const frame = requestAnimationFrame(() => reading.present(false));
    return () => cancelAnimationFrame(frame);
  }, [active, readable, reading]);
}

export function useReadingResult(pending: boolean, readable: boolean, completed: boolean, covered: boolean) {
  const reading = useContext(Reader);
  const focused = useWindowFocus();
  const active = usePlayerQueriesEnabled() && focused && !covered;
  useEffect(() => {
    if (!reading) return;
    if (pending) reading.pending();
    if ((!readable && !completed) || !active) return;
    const frame = requestAnimationFrame(() => reading.present(completed, readable));
    return () => cancelAnimationFrame(frame);
  }, [active, completed, pending, reading, readable]);
}
