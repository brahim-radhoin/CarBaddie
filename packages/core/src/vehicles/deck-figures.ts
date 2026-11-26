// The figures a deck card shows under the outline, chosen per device in Settings → Appearance (up to three,
// in the order picked). The apps work out and format each one; this is the list, its words and the setting.

/** `label` names it in Settings; `short` heads its tile on the card, where three share the width. */
export const DECK_FIGURES = [
  { id: "odometer", label: "Odometer", short: "Odometer" },
  { id: "next_service", label: "Next service", short: "Next service" },
  { id: "spent_year", label: "Total spent this year", short: "Spent" },
  { id: "last_service", label: "Last service", short: "Last service" },
  { id: "consumption", label: "Average consumption", short: "Consumption" },
  { id: "fuel_year", label: "Fuel spent this year", short: "Fuel" },
  { id: "pace", label: "Driving pace", short: "Pace" },
] as const;

export type DeckFigureId = (typeof DECK_FIGURES)[number]["id"];

export const MAX_DECK_FIGURES = 3;
export const DEFAULT_DECK_FIGURES: readonly DeckFigureId[] = ["odometer", "next_service", "spent_year"];

export function isDeckFigureId(value: unknown): value is DeckFigureId {
  return DECK_FIGURES.some((f) => f.id === value);
}

/** The saved choice: null (never chosen) gives the defaults, "" means none; unknown ids are dropped. */
export function parseDeckFigures(value: string | null | undefined): DeckFigureId[] {
  if (value == null) return [...DEFAULT_DECK_FIGURES];
  const out: DeckFigureId[] = [];
  for (const id of value.split(",")) if (isDeckFigureId(id) && !out.includes(id)) out.push(id);
  return out.slice(0, MAX_DECK_FIGURES);
}

export function serializeDeckFigures(ids: readonly DeckFigureId[]): string {
  return ids.slice(0, MAX_DECK_FIGURES).join(",");
}

/** Picking a figure adds it (dropping the oldest when three are shown); picking a shown one removes it. */
export function toggleDeckFigure(ids: readonly DeckFigureId[], id: DeckFigureId): DeckFigureId[] {
  if (ids.includes(id)) return ids.filter((x) => x !== id);
  return [...ids, id].slice(-MAX_DECK_FIGURES);
}
