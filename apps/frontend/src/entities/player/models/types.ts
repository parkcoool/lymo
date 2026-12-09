import type { GroundedFact } from "@lymo/schemas/doc";
import type { Lyric, WordNote } from "@lymo/schemas/shared";

export interface Section {
  lyrics: (Lyric & { translation?: string | null; wordNotes?: WordNote[] })[];
  note: string | null;
  facts?: GroundedFact[];
}
