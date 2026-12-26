import type { Section } from "../player/models/types";
import type { Setting } from "../setting/models/types";

import type { Activity } from "./week";

// Mirror the choices in Overview, Paragraph and Sentence. A hidden translation
// in a practice session is counted only if the reader actually reveals it.
export function hasReadableInterpretation(
  setting: Pick<Setting, "readingMode" | "showOriginal" | "showTranslation" | "showSectionNotes">,
  overview: string | null | undefined, sections: Section[], showOverview = setting.readingMode !== "listen",
) {
  const notes = setting.readingMode !== "listen";
  if (showOverview && overview?.trim()) return true;
  return sections.some(section => {
    if (notes && setting.showSectionNotes && section.note?.trim() && section.note !== "null") return true;
    return section.lyrics.some(line => {
      const translated = setting.showTranslation && !!line.translation?.trim();
      if (setting.readingMode === "learn" && setting.showOriginal && translated) return false;
      return translated || (notes && !!line.wordNotes?.length);
    });
  });
}

// One instance per reader entry, including device track changes. Never pass a
// track name, query text, playback position, user id or lyric to the counter.
export function createReading(send: (message: Activity) => void, now: () => number) {
  const surfaces = new Set<"screen" | "sheet">();
  let since: number | undefined;
  let elapsed = 0;
  let opened = false;
  let ready = false;
  let generating = false;
  let finished = false;
  let closed = false;
  let identified = false;
  return {
    active(value: boolean, surface: "screen" | "sheet" = "screen") {
      if (closed) return;
      if (value) surfaces.add(surface);
      else surfaces.delete(surface);
      if (surfaces.size && since === undefined) {
        since = now();
        if (!opened) send("open");
        opened = true;
      }
      if (!surfaces.size && since !== undefined) {
        elapsed += now() - since;
        since = undefined;
      }
    },
    identify(value: "unknown" | "identified" | "lookupError") {
      if (!identified && !closed && since !== undefined) {
        identified = true;
        send(value);
      }
    },
    retryRecognition() {
      identified = false;
    },
    pending() {
      if (!ready && !closed) generating = true;
    },
    present(complete: boolean, readable = true) {
      if (closed || since === undefined) return;
      if (readable && !ready) {
        ready = true;
        send({ type: "ready", generating, ms: elapsed + now() - since });
      }
      if (complete && !finished) {
        finished = true;
        send("finished");
      }
    },
    close() {
      if (!closed && opened && !ready && !finished) send("early");
      closed = true;
    },
  };
}
