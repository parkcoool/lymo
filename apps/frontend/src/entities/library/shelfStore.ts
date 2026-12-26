import { readShelf, updateShelf, type Shelf, type ShelfAction } from "./shelf";

interface ShelfStorage {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<unknown>;
}
interface State {
  shelf: Shelf;
  ready: boolean;
  error: boolean;
  corrupt: boolean;
  savingFailed: boolean;
}

// A new account may mount while a previous write is finishing. Serialize
// disk access without sharing any account's in-memory contents.
let writes = Promise.resolve();
export function createShelfStore(uid: string | undefined, storage: ShelfStorage) {
  const key = uid && "lymo-shelf-v1:" + uid;
  const listeners = new Set<() => void>();
  let state: State = { shelf: readShelf(null), ready: false, error: false, corrupt: false, savingFailed: false };
  let damaged: string | undefined;
  let generation = 0;
  let active = false;
  function publish(patch: Partial<State>) {
    state = { ...state, ...patch };
    listeners.forEach(listener => listener());
  }
  function load(confirmed?: string) {
    if (!key) return;
    const version = ++generation;
    const current = () => active && version === generation;
    damaged = undefined;
    publish({ error: false, corrupt: false });
    writes = writes.then(async () => {
      if (!current()) return;
      const raw = await storage.getItem(key);
      if (!current()) return;
      let shelf: Shelf;
      try {
        shelf = readShelf(raw);
      } catch {
        // A failed read must never enable reset. Even after confirmation,
        // re-read under the write lock and keep any newer or repaired data.
        if (raw === null || raw !== confirmed) {
          damaged = raw ?? undefined;
          publish({ error: true, corrupt: damaged !== undefined });
          return;
        }
        shelf = { ...readShelf(null), remember: false };
        await storage.setItem(key, JSON.stringify(shelf));
      }
      if (current()) publish({ shelf, ready: true });
    }).catch(() => {
      if (current()) publish({ error: true });
    });
  }
  function persist(next: Shelf) {
    if (!key) return;
    writes = writes.then(async () => {
      let failed = false;
      try {
        await storage.setItem(key, JSON.stringify(next));
      } catch {
        failed = true;
      }
      if (active && state.shelf === next && failed !== state.savingFailed) publish({ savingFailed: failed });
    });
  }
  return {
    mount() {
      active = true;
      if (!state.ready) load();
      return () => { active = false; generation++; };
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    snapshot: () => state,
    resetCorrupt: () => {
      if (active && state.corrupt && damaged !== undefined) load(damaged);
    },
    retry: () => {
      if (!active) return;
      if (state.ready) persist(state.shelf);
      else load();
    },
    dispatch(action: ShelfAction) {
      if (!active || !state.ready) return false;
      const next = updateShelf(state.shelf, action);
      if (next === state.shelf) return false;
      publish({ shelf: next });
      persist(next);
      return true;
    },
  };
}
