// The year in review on the Costs views: one calendar year of a vehicle next to the year before.
// Maintenance and fuel are kept apart ("Total spent" is maintenance only, fuel is "Fuel spent").

import { parseISO } from "../dates.ts";
import { computeFuelStats } from "../fuel/consumption.ts";
import type { Id } from "../types";

interface YearVehicle {
  initial_mileage?: number | null;
  acquisition_date?: string | null;
  maintenance_logs: readonly { id: Id; date: string; mileage: number; cost_milli: number; event_id?: Id | null; service_type?: { name: string } | null }[];
  odometer_readings: readonly { date: string; mileage: number }[];
  fuel_entries: readonly { id: Id; date: string; mileage: number; volume_ml: number; cost_milli: number; full_tank: boolean; missed_previous?: boolean }[];
}

export interface YearSummary {
  year: number;
  /** Years with any history (and the current one), newest first: what the year switcher offers. */
  years: number[];
  spent_milli: number;
  last_year_spent_milli: number;
  /** Garage visits (a log on its own counts as one). */
  visits: number;
  fuel_spent_milli: number;
  last_year_fuel_spent_milli: number;
  fuel_volume_ml: number;
  /** Km driven in the year, from the odometer records around it; null when it can't be told. */
  distance_km: number | null;
  /** Maintenance spent per km driven (fractional cents); null without a distance. */
  maintenance_per_km_milli: number | null;
  /** Full tank to full tank, for stretches that end in the year. */
  average_l_per_100km: number | null;
  /** The service type with the most spent in the year. */
  top_service: { name: string; total_milli: number } | null;
}

const yearOf = (iso: string) => parseISO(iso)?.y ?? NaN;

export function summariseYear(vehicle: YearVehicle, year: number, currentYear: number): YearSummary {
  const logs = vehicle.maintenance_logs;
  const fills = vehicle.fuel_entries;
  const inYear = <T extends { date: string }>(rows: readonly T[], y: number) => rows.filter((r) => yearOf(r.date) === y);

  const sum = (rows: readonly { cost_milli: number }[]) => rows.reduce((t, r) => t + r.cost_milli, 0);
  const yearLogs = inYear(logs, year);
  const yearFills = inYear(fills, year);

  // A visit is its logs' event, or the log itself when it was recorded on its own.
  const visits = new Set(yearLogs.map((l) => l.event_id ?? `log:${l.id}`)).size;

  const byType = new Map<string, number>();
  for (const l of yearLogs) if (l.service_type) byType.set(l.service_type.name, (byType.get(l.service_type.name) ?? 0) + l.cost_milli);
  let top: YearSummary["top_service"] = null;
  for (const [name, total_milli] of byType) {
    if (total_milli > 0 && (!top || total_milli > top.total_milli || (total_milli === top.total_milli && name < top.name))) top = { name, total_milli };
  }

  // Distance: from the highest reading before the year (or the first one in it) to the highest in it.
  // A reading below the starting odometer is a typo (an odometer can't read less than when the vehicle
  // was got): one visit logged at "258 km" made a year of 142,294 km.
  const floor = vehicle.initial_mileage ?? 0;
  const points = [
    ...logs, ...vehicle.odometer_readings, ...fills,
    ...(vehicle.acquisition_date && vehicle.initial_mileage != null ? [{ date: vehicle.acquisition_date, mileage: vehicle.initial_mileage }] : []),
  ].filter((p) => p.mileage >= floor);
  const before = points.filter((p) => yearOf(p.date) < year).map((p) => p.mileage);
  const during = points.filter((p) => yearOf(p.date) === year).map((p) => p.mileage);
  let distance: number | null = null;
  if (during.length) {
    const start = before.length ? Math.max(...before) : Math.min(...during);
    const end = Math.max(...during);
    distance = end > start ? end - start : null;
  }

  // Consumption: the fill-ups of the year plus the last full tank before it, so the first stretch counts.
  const lastFullBefore = [...fills].filter((f) => yearOf(f.date) < year && f.full_tank).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const stats = computeFuelStats(lastFullBefore ? [lastFullBefore, ...yearFills] : yearFills);

  const years = new Set<number>([currentYear]);
  for (const p of [...logs, ...fills, ...vehicle.odometer_readings]) {
    const y = yearOf(p.date);
    if (Number.isFinite(y)) years.add(y);
  }

  const spent = sum(yearLogs);
  return {
    year,
    years: [...years].sort((a, b) => b - a),
    spent_milli: spent,
    last_year_spent_milli: sum(inYear(logs, year - 1)),
    visits,
    fuel_spent_milli: sum(yearFills),
    last_year_fuel_spent_milli: sum(inYear(fills, year - 1)),
    fuel_volume_ml: yearFills.reduce((t, f) => t + f.volume_ml, 0),
    distance_km: distance,
    maintenance_per_km_milli: distance ? spent / distance : null,
    average_l_per_100km: stats.average_l_per_100km,
    top_service: top,
  };
}

/** "+12%" / "−8%" / null (nothing to compare with): this year against the one before. */
export function changeFromLastYear(now: number, before: number): string | null {
  if (before <= 0) return null;
  const pct = Math.round(((now - before) / before) * 100);
  return pct === 0 ? "Same as last year" : `${pct > 0 ? "+" : "−"}${Math.abs(pct)}% on last year`;
}
