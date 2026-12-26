import { readShelf, updateShelf, type Shelf, type ShelfAction } from "./shelf";

interface ShelfStorage {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<unknown>;
}
interface State {
  shelf: Shelf;
  ready: boolean;
  error: boolean;
  savingFailed: boolean;
}

// A new account may mount while a previous write is finishing. Serialize
// disk access without sharing any account's in-memory contents.
let writes = Promise.resolve();
export function createShelfStore(uid: string | undefined, storage: ShelfStorage) {
  const key = uid && "lymo-shelf-v1:" + uid;
  const listeners = new Set<() => void>();
  let state: State = { shelf: readShelf(null), ready: false, error: false, savingFailed: false };
  let generation = 0;
  let active = false;
  function publish(patch: Partial<State>) {
    state = { ...state, ...patch };
    listeners.forEach(listener => listener());
  }
  function load() {
    if (!key) return;
    const version = ++generation;
    publish({ error: false });
    void writes.then(() => storage.getItem(key)).then(raw => {
      if (active && version === generation) publish({ shelf: readShelf(raw), ready: true });
    }).catch(() => {
      if (active && version === generation) publish({ error: true });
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
