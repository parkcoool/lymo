import type { FavoriteItem } from "@lymo/schemas/functions";

import type { Clip, Visit } from "./shelf";

// A session is intentionally ephemeral. A listener may practice a filtered
// selection again without writing scores or changing the saved originals.
export interface Round {
  cards: readonly Clip[];
  index: number;
  revealed: boolean;
  again: readonly Clip[];
}

export type Answer = "show" | "remembered" | "again" | "repeat";

export function availableCards(entries: readonly (Visit | Clip | FavoriteItem)[]) {
  return entries.filter((entry): entry is Clip => "kind" in entry && !!entry.meaning.trim());
}

export function startRound(cards: readonly Clip[]): Round {
  return { cards, index: 0, revealed: false, again: [] };
}

export function answerCard(state: Round, action: Answer): Round {
  const current = state.cards[state.index];
  if (!current) {
    if (action !== "repeat") return state;
    return startRound(state.again.length ? state.again : state.cards);
  }
  if (action === "show") return state.revealed ? state : { ...state, revealed: true };
  if (!state.revealed || action === "repeat") return state;
  return {
    cards: state.cards,
    index: state.index + 1,
    revealed: false,
    again: action === "again" ? [...state.again, current] : state.again,
  };
}
