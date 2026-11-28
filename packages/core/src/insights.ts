// Insights: the figures behind the charts on the Costs and Fuel views and the garage dashboard, the same on
// both apps. Everything here works from data the app already keeps (logs, visits, fill-ups, odometer
// readings, service types); nothing is stored. Money in cents, distance in km, volume in ml, as elsewhere.
//
// - Odometer points below the starting odometer are typos and are ignored (as in maintenance/year.ts).
// - "Pace" is the vehicle's own: the distance between its earliest and latest odometer points within the
//   last year, over the days between them. It needs two points at least two weeks apart.
// - The forecast uses each service's effective interval (the vehicle's override, else the type's) and its
//   average cost on this vehicle; a service never paid for on this vehicle has no cost to project.

import { addDaysISO, daysBetweenISO, parseISO } from "./dates.ts";
import { computeFuelStats, type FuelFillUp } from "./fuel/consumption.ts";
import { serviceTypeZone, ZONE_LABEL, type ZoneId } from "./maintenance/zones.ts";
import { fuelPriceOf } from "./units.ts";
import type { Id, UpcomingMaintenanceItemData } from "./types";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

interface Point {
  date: string;
  mileage: number;
}

/** What the insights read from a vehicle (VehicleRead fits). */
export interface InsightVehicle {
  initial_mileage?: number | null;
  acquisition_date?: string | null;
  maintenance_logs: readonly { date: string; mileage: number; cost_milli: number; service_type_id?: Id | null; service_type?: { name: string; slug?: string | null; zone?: string | null } | null }[];
  odometer_readings: readonly Point[];
  fuel_entries: readonly (FuelFillUp & { station?: string | null })[];
  interval_overrides?: readonly { service_type_id: Id; override_interval_km?: number | null; override_interval_days?: number | null }[];
}

/** Every odometer point the vehicle has, without the typos below its starting odometer. */
function odometerPoints(v: InsightVehicle): Point[] {
  const floor = v.initial_mileage ?? 0;
  return [
    ...v.maintenance_logs,
    ...v.odometer_readings,
    ...v.fuel_entries,
    ...(v.acquisition_date && v.initial_mileage != null ? [{ date: v.acquisition_date, mileage: v.initial_mileage }] : []),
  ]
    .filter((p) => p.mileage >= floor && parseISO(p.date))
    .map((p) => ({ date: p.date, mileage: p.mileage }));
}

const monthOf = (iso: string) => iso.slice(0, 7);

/** The last `count` months up to the one of `today`, oldest first, as "2026-03". */
export function lastMonths(today: string, count: number): string[] {
  const t = parseISO(today);
  if (!t) return [];
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const m = t.y * 12 + t.m - i; // parseISO months are 0-based
    out.push(`${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, "0")}`);
  }
  return out;
}

/** "Mar", or "Jan 26" for January so a year boundary reads on a chart axis. */
export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${MONTHS[0]} ${String(y).slice(2)}` : MONTHS[m - 1];
}

// ------------------------------------------------------------------
// Month by month: fuel against maintenance, and distance driven
// ------------------------------------------------------------------

export interface MonthActivity {
  month: string;
  label: string;
  maintenance_milli: number;
  fuel_milli: number;
  /** Km driven in the month: its highest odometer point over the highest before it. Null without both. */
  distance_km: number | null;
}

export function monthlyActivity(v: InsightVehicle, today: string, count = 12): MonthActivity[] {
  const months = lastMonths(today, count);
  const rows = new Map(months.map((month) => [month, { month, label: monthLabel(month), maintenance_milli: 0, fuel_milli: 0, distance_km: null as number | null }]));
  for (const l of v.maintenance_logs) {
    const r = rows.get(monthOf(l.date));
    if (r) r.maintenance_milli += l.cost_milli;
  }
  for (const f of v.fuel_entries) {
    const r = rows.get(monthOf(f.date));
    if (r) r.fuel_milli += f.cost_milli;
  }
  const points = odometerPoints(v);
  for (const month of months) {
    const inMonth = points.filter((p) => monthOf(p.date) === month).map((p) => p.mileage);
    const before = points.filter((p) => monthOf(p.date) < month).map((p) => p.mileage);
    if (inMonth.length && before.length) {
      const km = Math.max(...inMonth) - Math.max(...before);
      rows.get(month)!.distance_km = km > 0 ? km : 0;
    }
  }
  return months.map((m) => rows.get(m)!);
}

// ------------------------------------------------------------------
// Year by year: maintenance spent each year (a running total only ever goes up, so it says little)
// ------------------------------------------------------------------

export interface YearSpend {
  year: number;
  total_milli: number;
  log_count: number;
}

/** Maintenance spent each year, from the year of the first log to today's year (empty years included), newest first. */
export function spendingByYear(v: Pick<InsightVehicle, "maintenance_logs">, today: string): YearSpend[] {
  const now = parseISO(today)?.y;
  if (now == null) return [];
  const byYear = new Map<number, YearSpend>();
  for (const l of v.maintenance_logs) {
    const y = parseISO(l.date)?.y;
    if (y == null || y > now) continue;
    const r = byYear.get(y) ?? { year: y, total_milli: 0, log_count: 0 };
    r.total_milli += l.cost_milli;
    r.log_count += 1;
    byYear.set(y, r);
  }
  if (byYear.size === 0) return [];
  const first = Math.min(...byYear.keys());
  const out: YearSpend[] = [];
  for (let y = now; y >= first; y--) out.push(byYear.get(y) ?? { year: y, total_milli: 0, log_count: 0 });
  return out;
}

// ------------------------------------------------------------------
// Fuel: consumption and price over time
// ------------------------------------------------------------------

export interface FuelTrend {
  /** Litres per 100 km at each full tank that closes a measured stretch, oldest first. */
  consumption: { date: string; l_per_100km: number }[];
  /** What a litre cost at each fill-up, in millionths of the currency, oldest first. */
  price: { date: string; micro_per_litre: number }[];
}

export function fuelTrend(entries: InsightVehicle["fuel_entries"]): FuelTrend {
  const stats = computeFuelStats(entries);
  const byDate = [...entries].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.mileage - b.mileage));
  const consumption: FuelTrend["consumption"] = [];
  const price: FuelTrend["price"] = [];
  for (const e of byDate) {
    const c = stats.consumption.get(e.id);
    if (c != null) consumption.push({ date: e.date, l_per_100km: c });
    const p = fuelPriceOf(e.cost_milli, e.volume_ml);
    if (p != null) price.push({ date: e.date, micro_per_litre: p });
  }
  return { consumption, price };
}

// ------------------------------------------------------------------
// Pace, and when services will really fall due
// ------------------------------------------------------------------

export interface DrivingPace {
  km_per_day: number;
  /** Km a month at this pace (30.44 days). */
  km_per_month: number;
  /** The span measured: from this date to `until`. */
  since: string;
  until: string;
}

export function drivingPace(v: InsightVehicle, today: string, windowDays = 365): DrivingPace | null {
  const from = addDaysISO(today, -windowDays);
  const points = odometerPoints(v).filter((p) => p.date >= from && p.date <= today);
  if (points.length < 2) return null;
  points.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.mileage - b.mileage));
  const first = points[0];
  const last = points.reduce((best, p) => (p.mileage > best.mileage ? p : best), points[0]);
  const days = daysBetweenISO(first.date, last.date) ?? 0;
  const km = last.mileage - first.mileage;
  if (days < 14 || km <= 0) return null;
  const perDay = km / days;
  return { km_per_day: perDay, km_per_month: perDay * 30.44, since: first.date, until: last.date };
}

export interface DueForecast<TId = Id> {
  serviceTypeId: TId;
  name: string;
  status: UpcomingMaintenanceItemData["status"];
  /** The day it falls due: the earlier of its date and the day the pace reaches its distance. */
  date: string;
  /** Which limit comes first. */
  by: "date" | "distance";
}

/**
 * When each service falls due, by its date or by the distance at the vehicle's pace, soonest first.
 * Services never done on this vehicle are left out: with no history there is nothing to project from (the
 * Overview lists them as "Never done").
 */
export function projectDueDates<TId extends string | number = Id>(
  items: readonly UpcomingMaintenanceItemData<TId>[],
  pace: DrivingPace | null,
  today: string,
): DueForecast<TId>[] {
  const out: DueForecast<TId>[] = [];
  for (const item of items) {
    if (item.status === "NeverDone") continue;
    const byDate = item.details?.byDate;
    const byKm = item.details?.byMileage;
    let date: string | null = null;
    let by: DueForecast["by"] = "date";
    if (byDate) date = byDate.due < today ? today : byDate.due;
    // Past its distance it is due now, pace or not; ahead of it, the pace says when it gets there.
    if (byKm && (byKm.remainingKm <= 0 || pace)) {
      const kmDate = byKm.remainingKm <= 0 ? today : addDaysISO(today, Math.ceil(byKm.remainingKm / pace!.km_per_day));
      if (!date || kmDate < date) {
        date = kmDate;
        by = "distance";
      }
    }
    if (date) out.push({ serviceTypeId: item.serviceTypeId, name: item.serviceTypeName, status: item.status, date, by });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.name.localeCompare(b.name)));
}

export interface SpendingForecast<TId = Id> {
  total_milli: number;
  /** Each service expected in the period, with how often and what it usually costs here. */
  items: { serviceTypeId: TId; name: string; times: number; cents: number }[];
  /** Services due in the period that were never paid for on this vehicle (no cost to project). */
  unpriced: string[];
}

/**
 * What the next `months` are likely to cost in maintenance: each service at its projected due date and then
 * every interval after it (the shorter of its days and, at the vehicle's pace, its distance), times its
 * average cost on this vehicle.
 */
export function forecastSpending<TId extends string | number = Id>(
  v: InsightVehicle,
  types: readonly { id: TId; name: string; recommended_interval_km?: number | null; recommended_interval_days?: number | null }[],
  due: readonly DueForecast<TId>[],
  pace: DrivingPace | null,
  today: string,
  months = 12,
): SpendingForecast<TId> {
  const end = addDaysISO(today, Math.round(months * 30.44));
  const costs = new Map<string, { sum: number; n: number }>();
  for (const l of v.maintenance_logs) {
    if (!l.service_type_id) continue;
    const c = costs.get(String(l.service_type_id)) ?? { sum: 0, n: 0 };
    c.sum += l.cost_milli;
    c.n += 1;
    costs.set(String(l.service_type_id), c);
  }
  const items: SpendingForecast<TId>["items"] = [];
  const unpriced: string[] = [];
  for (const d of due) {
    if (d.date > end) continue;
    const type = types.find((t) => t.id === d.serviceTypeId);
    if (!type) continue;
    const ov = v.interval_overrides?.find((o) => String(o.service_type_id) === String(type.id));
    const days = ov?.override_interval_days ?? type.recommended_interval_days ?? null;
    const km = ov?.override_interval_km ?? type.recommended_interval_km ?? null;
    const byKm = km && pace ? km / pace.km_per_day : null;
    const period = Math.max(1, Math.round(Math.min(days ?? Infinity, byKm ?? Infinity)));
    const span = daysBetweenISO(d.date, end) ?? 0;
    const times = Number.isFinite(period) ? 1 + Math.floor(span / period) : 1;
    const c = costs.get(String(type.id));
    if (!c || c.sum <= 0) {
      unpriced.push(type.name);
      continue;
    }
    const each = Math.round(c.sum / c.n);
    items.push({ serviceTypeId: type.id, name: type.name, times, cents: each * times });
  }
  items.sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));
  return { total_milli: items.reduce((s, i) => s + i.cents, 0), items, unpriced: unpriced.sort() };
}

// ------------------------------------------------------------------
// Where the money goes: by part of the vehicle, by garage
// ------------------------------------------------------------------

export interface ZoneSpend {
  zone: ZoneId;
  label: string;
  total_milli: number;
}

/** Maintenance by part of the vehicle (the outline's parts), most first; parts with nothing spent left out. */
export function spendingByZone(v: InsightVehicle): ZoneSpend[] {
  const sums = new Map<ZoneId, number>();
  for (const l of v.maintenance_logs) {
    if (!l.service_type || l.cost_milli <= 0) continue;
    const z = serviceTypeZone(l.service_type);
    sums.set(z, (sums.get(z) ?? 0) + l.cost_milli);
  }
  return [...sums.entries()]
    .map(([zone, total_milli]) => ({ zone, label: ZONE_LABEL[zone], total_milli }))
    .sort((a, b) => b.total_milli - a.total_milli || a.label.localeCompare(b.label));
}

export interface ShopSpend {
  name: string;
  total_milli: number;
  visits: number;
}

/** Spending by garage (visits) and by fuel station (fill-ups), most first. Names compare without case. */
export function spendingByPlace(
  visits: readonly { shop: string | null; total_cost_milli: number }[],
  fills: readonly { station?: string | null; cost_milli: number }[] = [],
): { garages: ShopSpend[]; stations: ShopSpend[] } {
  const tally = (entries: { name: string | null | undefined; cents: number }[]) => {
    const m = new Map<string, ShopSpend>();
    for (const e of entries) {
      const name = e.name?.trim();
      if (!name) continue;
      const key = name.toLocaleLowerCase();
      const s = m.get(key) ?? { name, total_milli: 0, visits: 0 };
      s.total_milli += e.cents;
      s.visits += 1;
      m.set(key, s);
    }
    return [...m.values()].sort((a, b) => b.total_milli - a.total_milli || a.name.localeCompare(b.name));
  };
  return {
    garages: tally(visits.map((v) => ({ name: v.shop, cents: v.total_cost_milli }))),
    stations: tally(fills.map((f) => ({ name: f.station, cents: f.cost_milli }))),
  };
}

// ------------------------------------------------------------------
// The garage: every vehicle together
// ------------------------------------------------------------------

export interface GarageVehicleFigures<TId = Id> {
  id: TId;
  name: string;
  /** Maintenance and fuel in the calendar year of `today`. */
  year_maintenance_milli: number;
  year_fuel_milli: number;
  /** Maintenance and fuel over the distance since the starting odometer, in cents per km; null without it. */
  cost_per_km_milli: number | null;
}

export interface GarageSummary<TId = Id> {
  vehicles: GarageVehicleFigures<TId>[];
  year_total_milli: number;
}

export function summariseGarage<TId>(
  vehicles: readonly (InsightVehicle & { id: TId; make: string; model: string; current_mileage: number | null })[],
  today: string,
): GarageSummary<TId> {
  const year = today.slice(0, 4);
  const rows = vehicles.map((v) => {
    const inYear = (d: string) => d.startsWith(year);
    const yearMaint = v.maintenance_logs.filter((l) => inYear(l.date)).reduce((s, l) => s + l.cost_milli, 0);
    const yearFuel = v.fuel_entries.filter((f) => inYear(f.date)).reduce((s, f) => s + f.cost_milli, 0);
    const all = v.maintenance_logs.reduce((s, l) => s + l.cost_milli, 0) + v.fuel_entries.reduce((s, f) => s + f.cost_milli, 0);
    const km = v.initial_mileage != null && v.current_mileage != null ? v.current_mileage - v.initial_mileage : null;
    return {
      id: v.id,
      name: `${v.make} ${v.model}`.trim(),
      year_maintenance_milli: yearMaint,
      year_fuel_milli: yearFuel,
      cost_per_km_milli: km && km > 0 && all > 0 ? all / km : null,
    };
  });
  rows.sort((a, b) => b.year_maintenance_milli + b.year_fuel_milli - (a.year_maintenance_milli + a.year_fuel_milli) || a.name.localeCompare(b.name));
  return { vehicles: rows, year_total_milli: rows.reduce((s, r) => s + r.year_maintenance_milli + r.year_fuel_milli, 0) };
}

export interface GarageDue<TId = Id> extends DueForecast<TId> {
  vehicleId: TId;
  vehicle: string;
}

/** What is coming up across the garage, soonest first: each vehicle's projected due dates, merged. */
export function garageTimeline<TId>(
  perVehicle: readonly { vehicleId: TId; vehicle: string; due: readonly DueForecast<TId>[] }[],
  limit = 8,
): GarageDue<TId>[] {
  return perVehicle
    .flatMap((v) => v.due.map((d) => ({ ...d, vehicleId: v.vehicleId, vehicle: v.vehicle })))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.vehicle.localeCompare(b.vehicle)))
    .slice(0, limit);
}

/**
 * Per service type, its latest log date and highest mileage: what the due-date engine needs, worked out
 * from logs already loaded (the repository's service type summaries give the same).
 */
export function logSummaries<TId extends string | number = Id>(
  logs: readonly { date: string; mileage: number; service_type_id?: TId | null }[],
): { service_type_id: TId; last_log_date: string; last_log_mileage: number }[] {
  const m = new Map<TId, { service_type_id: TId; last_log_date: string; last_log_mileage: number }>();
  for (const l of logs) {
    if (l.service_type_id == null) continue;
    const s = m.get(l.service_type_id);
    if (!s) m.set(l.service_type_id, { service_type_id: l.service_type_id, last_log_date: l.date, last_log_mileage: l.mileage });
    else {
      if (l.date > s.last_log_date) s.last_log_date = l.date;
      if (l.mileage > s.last_log_mileage) s.last_log_mileage = l.mileage;
    }
  }
  return [...m.values()];
}
