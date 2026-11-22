// Fuel consumption from a vehicle's fill-ups, by the full-tank method: the fuel put in from one
// full tank up to and including the next full tank, over the distance between the two.
//
// - Partial fills count towards the next full tank; on their own they say nothing.
// - "Missed a fill-up before this one" breaks the chain: the fuel of the missing fill-up is
//   unknown, so that stretch is left out and measuring starts again at the next full tank.
// - Fill-ups are taken in date order (odometer breaks ties on the same day). A full tank at or
//   below the previous one's odometer (a replaced odometer, a typo) gives no reading and starts a
//   new stretch: odometers get replaced, so the date is what orders history.
// - All maths is in millilitres, km and cents; apps convert for display (units.ts).

import type { Id } from "../types";

/** What the calculation needs from a fill-up (FuelEntryRead fits). */
export interface FuelFillUp {
  id: Id;
  date: string;
  mileage: number;
  volume_ml: number;
  cost_cents: number;
  full_tank: boolean;
  missed_previous?: boolean;
}

export interface FuelStats {
  fill_ups: number;
  total_volume_ml: number;
  total_cost_cents: number;
  /** Average over every measured stretch: their fuel over their distance. Null until two full tanks. */
  average_l_per_100km: number | null;
  /** The most recent measured stretch. */
  last_l_per_100km: number | null;
  /** Distance covered by measured stretches. */
  measured_km: number;
  /** Fuel cost per km over measured stretches, in cents (fractional). */
  cost_per_km_cents: number | null;
  /** Litres per 100 km for each full tank that closes a measured stretch, by fill-up id. */
  consumption: ReadonlyMap<Id, number>;
}

export function computeFuelStats(entries: readonly FuelFillUp[]): FuelStats {
  const ordered = [...entries].sort(
    (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) || a.mileage - b.mileage || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );

  const consumption = new Map<Id, number>();
  let totalVolume = 0;
  let totalCost = 0;
  let measuredKm = 0;
  let measuredMl = 0;
  let measuredCost = 0;
  let last: number | null = null;

  // The full tank the current stretch started at, and what was put in since.
  let anchor: FuelFillUp | null = null;
  let stretchMl = 0;
  let stretchCost = 0;

  for (const e of ordered) {
    totalVolume += e.volume_ml;
    totalCost += e.cost_cents;

    if (e.missed_previous) anchor = null;
    if (anchor) {
      stretchMl += e.volume_ml;
      stretchCost += e.cost_cents;
    }
    if (!e.full_tank) continue;

    if (anchor && e.mileage > anchor.mileage && stretchMl > 0) {
      const km = e.mileage - anchor.mileage;
      const litresPer100 = stretchMl / 1000 / km * 100;
      consumption.set(e.id, litresPer100);
      last = litresPer100;
      measuredKm += km;
      measuredMl += stretchMl;
      measuredCost += stretchCost;
    }
    anchor = e;
    stretchMl = 0;
    stretchCost = 0;
  }

  return {
    fill_ups: ordered.length,
    total_volume_ml: totalVolume,
    total_cost_cents: totalCost,
    average_l_per_100km: measuredKm > 0 ? measuredMl / 1000 / measuredKm * 100 : null,
    last_l_per_100km: last,
    measured_km: measuredKm,
    cost_per_km_cents: measuredKm > 0 ? measuredCost / measuredKm : null,
    consumption,
  };
}
