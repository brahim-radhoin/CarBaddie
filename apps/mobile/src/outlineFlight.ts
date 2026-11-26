/**
 * Where a vehicle's outline was on screen when its card was opened, so the vehicle page can start its small
 * outline at exactly that spot and size and let it glide into the corner: one drawing moving, not two.
 * Kept for a moment only; a page opened any other way just shows the small outline in place.
 */
export interface FlightRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

let origin: { vehicleId: string; rect: FlightRect; at: number } | null = null;

export function setOutlineOrigin(vehicleId: string, rect: FlightRect) {
  origin = { vehicleId, rect, at: Date.now() };
}

/** The spot the outline left from, once, if it was this vehicle and moments ago. */
export function takeOutlineOrigin(vehicleId: string): FlightRect | null {
  const o = origin;
  origin = null;
  return o && o.vehicleId === vehicleId && Date.now() - o.at < 2000 ? o.rect : null;
}
