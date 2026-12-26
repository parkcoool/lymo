import { TrackSummarySchema } from "@lymo/schemas/doc";

const CardSchema = TrackSummarySchema.pick({ title: true, artists: true, albumArt: true });

type Summary = { id: string; data: () => unknown };

export default function readTrackCards(docs: readonly Summary[]) {
  const cards = docs.flatMap((doc) => {
    const result = CardSchema.safeParse(doc.data());
    return result.success ? [{ ...result.data, id: doc.id }] : [];
  });
  if (docs.length && !cards.length) throw new Error("곡 목록 형식을 확인할 수 없어요.");
  return cards;
}
