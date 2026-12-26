import type { Activity } from "./week";

// One instance per reader entry, including device track changes. Never pass a
// track name, query text, playback position, user id or lyric to the counter.
export function createReading(send: (message: Activity) => void, now: () => number) {
  let since: number | undefined;
  let elapsed = 0;
  let opened = false;
  let ready = false;
  let generating = false;
  let finished = false;
  let closed = false;
  let identified = false;
  return {
    active(value: boolean) {
      if (closed) return;
      if (value && since === undefined) {
        since = now();
        if (!opened) send("open");
        opened = true;
      }
      if (!value && since !== undefined) {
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
    pending() {
      if (!ready && !closed) generating = true;
    },
    present(complete: boolean) {
      if (closed || since === undefined) return;
      if (!ready) {
        ready = true;
        send({ type: "ready", generating, ms: elapsed + now() - since });
      }
      if (complete && !finished) {
        finished = true;
        send("finished");
      }
    },
    close() {
      if (!closed && opened && !ready) send("early");
      closed = true;
    },
  };
}
