// Which vehicles are on the garage deck and which are in the list above it, and in what order.
//
// The deck is the favourites: vehicles the user starred (`is_favorite` true). Unset (NULL) and
// unstarred vehicles are in the list, so "unset" resolves the same on every device. The deck can
// be empty: the apps then ask the user to star a vehicle (a vehicle added while nothing is starred
// is starred for them, so a first vehicle lands on the deck).
//
// The order the user arranged is a synced preference (`garage_order`, a list of vehicle ids). It
// only sorts the deck and the list; it never decides what is on the deck. Vehicles it doesn't
// name (new ones, or every vehicle before the user arranges anything) follow in creation order,
// and ids it names that are gone (deleted, merged) are skipped.

export interface GarageVehicle {
  id: string;
  is_favorite?: boolean | null;
}

export interface Garage<T> {
  /** The favourites, shown as big cards. Empty until a vehicle is starred. */
  deck: T[];
  /** Everything else, for the compact list. */
  others: T[];
}

const byIdAsc = (a: GarageVehicle, b: GarageVehicle) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function splitGarage<T extends GarageVehicle>(vehicles: readonly T[], order: readonly string[] = []): Garage<T> {
  const arranged = arrange([...vehicles].sort(byIdAsc), order);
  return { deck: arranged.filter((v) => v.is_favorite === true), others: arranged.filter((v) => v.is_favorite !== true) };
}

/** The ids it names first, in its order; the rest after them by id. */
function arrange<T extends GarageVehicle>(byId: readonly T[], order: readonly string[]): T[] {
  const rank = new Map<string, number>();
  order.forEach((id, i) => {
    if (!rank.has(id)) rank.set(id, i);
  });
  const named = byId.filter((v) => rank.has(v.id)).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
  return [...named, ...byId.filter((v) => !rank.has(v.id))];
}

/**
 * The order to save after moving one vehicle a place earlier (-1) or later (+1) within its group
 * (the deck or the list). Saving every vehicle, deck first, keeps what is shown exactly as shown.
 * Returns null when it can't move that way.
 */
export function moveInGarage(garage: Garage<GarageVehicle>, id: string, step: -1 | 1): string[] | null {
  const group = garage.deck.some((v) => v.id === id) ? [...garage.deck] : [...garage.others];
  const from = group.findIndex((v) => v.id === id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= group.length) return null;
  [group[from], group[to]] = [group[to], group[from]];
  const deck = garage.deck.some((v) => v.id === id) ? group : garage.deck;
  const others = garage.deck.some((v) => v.id === id) ? garage.others : group;
  return [...deck, ...others].map((v) => v.id);
}

/** Move a vehicle to position `to` in its own group (the deck or the others), as a drag does. The full new order, or null if nothing moves. */
export function moveInGarageTo(garage: Garage<GarageVehicle>, id: string, to: number): string[] | null {
  const inDeck = garage.deck.some((v) => v.id === id);
  const group = inDeck ? [...garage.deck] : [...garage.others];
  const from = group.findIndex((v) => v.id === id);
  const target = Math.max(0, Math.min(group.length - 1, to));
  if (from < 0 || target === from) return null;
  const [moved] = group.splice(from, 1);
  group.splice(target, 0, moved);
  return [...(inDeck ? group : garage.deck), ...(inDeck ? garage.others : group)].map((v) => v.id);
}
