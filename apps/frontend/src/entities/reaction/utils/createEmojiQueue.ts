const MAX_EMOJIS_ON_SCREEN = 50;
const MAX_PENDING_EMOJIS = 100;
export const EMOJI_LIFETIME_MS = 4000;

export interface EmojiItem {
  id: string;
  emoji: string;
}

interface PendingEmoji {
  bucketId: string;
  emoji: string;
  ready: boolean;
}

type ReactionCounts = Partial<Record<string, number>>;

export default function createEmojiQueue(onChange: (items: EmojiItem[]) => void, createId: () => string) {
  let active = false;
  let items: EmojiItem[] = [];
  const pending: PendingEmoji[] = [];
  const shown = new Map<string, Record<string, number>>();
  const timers = new Set<ReturnType<typeof setTimeout>>();

  function schedule(callback: () => void, duration: number) {
    const timer = setTimeout(() => {
      timers.delete(timer);
      callback();
    }, duration);
    timers.add(timer);
  }

  function fillOpenSlots(remaining = items) {
    let changed = remaining !== items;
    items = remaining;

    while (items.length < MAX_EMOJIS_ON_SCREEN) {
      const index = pending.findIndex((item) => item.ready);
      if (index === -1) break;

      const [{ bucketId, emoji }] = pending.splice(index, 1);
      const id = createId();
      items = [...items, { id, emoji }];
      changed = true;

      const shownInBucket = shown.get(bucketId) ?? {};
      shownInBucket[emoji] = (shownInBucket[emoji] ?? 0) + 1;
      shown.set(bucketId, shownInBucket);

      schedule(() => fillOpenSlots(items.filter((item) => item.id !== id)), EMOJI_LIFETIME_MS);
    }

    if (changed) onChange(items);
  }

  function addBucket(bucketId: string, counts: ReactionCounts) {
    if (!active || pending.length >= MAX_PENDING_EMOJIS) return;

    const emojiCounts = Object.entries(counts).flatMap(([emoji, count]) =>
      emoji !== "comment" && typeof count === "number" && Number.isSafeInteger(count) && count > 0
        ? [{ emoji, count }]
        : []
    );
    const total = emojiCounts.reduce((sum, { count }) => sum + count, 0);
    const scale = Math.min(1, MAX_EMOJIS_ON_SCREEN / Math.max(1, total));

    const shownInBucket = shown.get(bucketId);
    const pendingInBucket = pending.filter((item) => item.bucketId === bucketId);
    const jitter = shownInBucket || pendingInBucket.length > 0 ? 250 : 1000;

    for (const { emoji, count } of emojiCounts) {
      const target = Math.floor(count * scale);
      const alreadyShown = shownInBucket?.[emoji] ?? 0;
      const alreadyPending = pendingInBucket.filter((item) => item.emoji === emoji).length;
      const spaces = MAX_PENDING_EMOJIS - pending.length;
      const additions = Math.min(target - alreadyShown - alreadyPending, spaces);

      for (let index = 0; index < additions; index++) {
        const item = { bucketId, emoji, ready: false };
        pending.push(item);
        schedule(() => {
          item.ready = true;
          fillOpenSlots();
        }, Math.random() * jitter);
      }
    }
  }

  function start() {
    active = true;
  }

  function stop() {
    active = false;
    items = [];
    pending.length = 0;
    shown.clear();
    timers.forEach(clearTimeout);
    timers.clear();
  }

  return { addBucket, start, stop };
}
