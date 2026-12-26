import type { Language } from "@lymo/schemas/shared";

export interface AlbumCard {
  trackId: string;
  storyId?: string;
  title: string;
  artists: string[];
  albumArt: string;
  language: Language;
}

export interface Visit extends AlbumCard {
  viewedAt: number;
  line?: number;
  pending?: boolean;
}

export interface Clip extends AlbumCard {
  kind: "line" | "word";
  text: string;
  meaning: string;
  line: number;
  savedAt: number;
}

export interface Shelf {
  visits: Visit[];
  clips: Clip[];
  remember: boolean;
}

export const visitLimit = 60;
export const clipLimit = 240;

export function sanitizeCard(card: AlbumCard): AlbumCard {
  const { trackId, title, artists, albumArt, language } = card;
  // Discard inline MediaSession artwork. Never persist a full cover bitmap,
  // signed URLs with query parameters, or the device's playback session key.
  return {
    trackId, language, ...(typeof card.storyId === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(card.storyId)
      ? { storyId: card.storyId } : {}), title: title.slice(0, 240),
    artists: artists.slice(0, 6).map(name => name.slice(0, 120)),
    albumArt: /^https:\/\/[^?#\s]{1,512}$/i.test(albumArt) ? albumArt : "",
  };
}

function validLine(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 300;
}

function isCard(item: unknown): item is AlbumCard {
  if (!item || typeof item !== "object") return false;
  const card = item as Partial<AlbumCard>;
  return typeof card.trackId === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(card.trackId) &&
    (card.language === "ko" || card.language === "en") &&
    typeof card.title === "string" && typeof card.albumArt === "string" &&
    Array.isArray(card.artists) && card.artists.every(name => typeof name === "string");
}

export const visitKey = ({ trackId, language }: AlbumCard) => `${trackId}:${language}`;
export const clipKey = (clip: Clip) => JSON.stringify([
  visitKey(clip), clip.storyId, clip.line, clip.kind, clip.text, clip.meaning,
]);

// An early bookmark has no translation yet. Keep its identity when
// progress arrives but never merge two different published meanings.
export function findBookmark(clips: readonly Clip[], candidate: Clip) {
  const key = clipKey(candidate);
  const saved = clips.find(clip => clipKey(clip) === key);
  if (saved || candidate.kind !== "line" || candidate.storyId || !candidate.meaning) return saved;
  const pendingKey = clipKey({ ...candidate, meaning: "" });
  return clips.find(clip => !clip.storyId && clipKey(clip) === pendingKey);
}

export function readShelf(raw: string | null): Shelf {
  const empty: Shelf = { remember: true, visits: [], clips: [] };
  if (raw === null) return empty;
  const data = JSON.parse(raw);
  if (!data || typeof data !== "object" || !Array.isArray(data.visits) || !Array.isArray(data.clips)) {
    throw new Error("저장된 보관함을 읽지 못했어요.");
  }
  const remember = data.remember !== false;
  const visits: Visit[] = remember ? data.visits.slice(0, visitLimit).flatMap((item: Visit) => {
    if (!isCard(item) || !Number.isFinite(item.viewedAt)) return [];
    return [{ ...sanitizeCard(item), viewedAt: item.viewedAt, pending: item.pending === true,
      ...(validLine(item.line) && { line: item.line }) }];
  }) : [];
  const clips: Clip[] = data.clips.slice(0, clipLimit).flatMap((item: Clip) => {
    if (!isCard(item) || (item.kind !== "line" && item.kind !== "word") || !validLine(item.line) ||
      !Number.isFinite(item.savedAt) || typeof item.text !== "string" || !item.text.trim() ||
      typeof item.meaning !== "string") return [];
    return [{ ...sanitizeCard(item), kind: item.kind, savedAt: item.savedAt,
      line: item.line, text: item.text.slice(0, 900), meaning: item.meaning.slice(0, 800) }];
  });
  return { visits, clips, remember };
}

export type ShelfAction =
  | { type: "open"; visit: Visit }
  | { type: "position"; key: string; viewedAt: number; line: number | null }
  | { type: "forget"; key?: string }
  | { type: "history"; enabled: boolean }
  | { type: "resolve"; card: AlbumCard; lines: readonly { text: string; translation?: string | null;
    wordNotes?: readonly { word: string; note: string }[] }[] }
  | { type: "toggle"; clip: Clip }
  | { type: "removeClip"; clip: Clip }
  | { type: "deleteClips"; kind: Clip["kind"] };

export function updateShelf(shelf: Shelf, action: ShelfAction): Shelf {
  switch (action.type) {
    case "history":
      return { ...shelf, remember: action.enabled, visits: action.enabled ? shelf.visits : [] };
    case "forget":
      return { ...shelf, visits: action.key ? shelf.visits.filter(item => visitKey(item) !== action.key) : [] };
    case "open": {
      if (!shelf.remember) return shelf;
      const { visit } = action;
      const key = visitKey(visit);
      const current = shelf.visits.find(item => visitKey(item) === key);
      if (current && current.viewedAt > visit.viewedAt) return shelf;
      // A different interpretation may use a different set of lyrics.
      const resume = current?.storyId === visit.storyId || (current?.pending && current.viewedAt === visit.viewedAt);
      const next: Visit = { ...sanitizeCard(visit), line: visit.line ?? (resume ? current?.line : undefined),
        viewedAt: visit.viewedAt, pending: visit.pending };
      return { ...shelf, visits: [next, ...shelf.visits.filter(item => visitKey(item) !== key)].slice(0, visitLimit) };
    }
    case "position": {
      if (!shelf.remember || (action.line !== null && !validLine(action.line))) return shelf;
      const line = action.line ?? undefined;
      const index = shelf.visits.findIndex(item => visitKey(item) === action.key && item.viewedAt === action.viewedAt);
      if (index < 0 || shelf.visits[index].line === line) return shelf;
      const visits = shelf.visits.slice();
      visits[index] = { ...visits[index], line };
      return { ...shelf, visits };
    }
    case "resolve": {
      // A line can be saved while a story is still being generated. Only fill in
      // a missing translation if the text and zero-based line still agree.
      const { card, lines } = action;
      if (!card.storyId) return shelf;
      const keys = new Set(shelf.clips.map(clipKey));
      let changed = false;
      const clips = shelf.clips.flatMap(item => {
        const row = lines[item.line];
        if (!row || visitKey(item) !== visitKey(card) || (item.storyId && item.storyId !== card.storyId)) return [item];
        const meaning = item.kind === "word"
          ? row.wordNotes?.find(note => note.word === item.text && note.note === item.meaning)?.note
          : row.text === item.text ? row.translation?.slice(0, 800) ?? "" : undefined;
        if (meaning === undefined || (item.meaning && item.meaning !== meaning)) return [item];
        if (item.storyId && item.meaning === meaning) return [item];
        const next = { ...item, storyId: card.storyId, meaning };
        changed = true;
        if (keys.has(clipKey(next))) return [];
        keys.add(clipKey(next));
        return [next];
      });
      return changed ? { ...shelf, clips } : shelf;
    }
    case "removeClip": {
      // Deleting from a stale confirmation must never resurrect a removed item.
      const key = clipKey(action.clip);
      const clips = shelf.clips.filter(item => item.savedAt !== action.clip.savedAt || clipKey(item) !== key);
      return clips.length === shelf.clips.length ? shelf : { ...shelf, clips };
    }
    case "deleteClips":
      return { ...shelf, clips: shelf.clips.filter(clip => clip.kind !== action.kind) };
    case "toggle": {
      const { clip } = action;
      const key = clipKey(clip);
      const other = shelf.clips.filter(item => clipKey(item) !== key);
      if (other.length < shelf.clips.length) return { ...shelf, clips: other };
      if (shelf.clips.length >= clipLimit || !validLine(clip.line) || !clip.text.trim() ||
        clip.text.length > 900 || clip.meaning.length > 800) return shelf;
      const next = { ...sanitizeCard(clip), line: clip.line, kind: clip.kind, text: clip.text,
        meaning: clip.meaning, savedAt: clip.savedAt };
      return { ...shelf, clips: [next, ...shelf.clips] };
    }
  }
}
