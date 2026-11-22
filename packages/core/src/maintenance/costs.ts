// What a vehicle's maintenance cost, and its visits by month: the same figures and groups on both
// apps' Costs and Activity views. Maintenance only: fuel has its own figures (fuel/consumption.ts).

import { daysBetweenISO, formatMonthISO, parseISO } from "../dates.ts";
import type { Id } from "../types";

export interface CostSummary {
  /** "Total spent". */
  total_cents: number;
  this_year_cents: number;
  log_count: number;
  /** Per log, rounded to whole cents; 0 without logs. */
  average_cents: number;
  /** Km covered since the starting odometer; null when it isn't known. */
  distance_km: number | null;
  /** Total spent over distance_km, in cents (fractional); null when either is missing. */
  cost_per_km_cents: number | null;
  last_service_date: string | null;
  days_since_last_service: number | null;
  /** The six service types with the most spent, most first (only those with a cost). */
  top_service_types: { service_type_id: Id; name: string; total_cents: number; log_count: number }[];
  /** Running total by log date, oldest first: one point per date. */
  cumulative: { date: string; cumulative_cents: number }[];
}

export function summariseCosts(
  vehicle: {
    initial_mileage?: number | null;
    current_mileage: number | null;
    maintenance_logs: readonly { date: string; cost_cents: number; service_type_id?: Id | null; service_type?: { name: string } | null }[];
  },
  today: string,
): CostSummary {
  const logs = vehicle.maintenance_logs;
  const year = parseISO(today)?.y;
  let total = 0;
  let thisYear = 0;
  let last: string | null = null;
  const byType = new Map<Id, { service_type_id: Id; name: string; total_cents: number; log_count: number }>();
  const byDate = new Map<string, number>();
  for (const log of logs) {
    total += log.cost_cents;
    if (year != null && parseISO(log.date)?.y === year) thisYear += log.cost_cents;
    if (!last || log.date > last) last = log.date;
    byDate.set(log.date, (byDate.get(log.date) ?? 0) + log.cost_cents);
    if (log.service_type_id && log.service_type) {
      const t = byType.get(log.service_type_id) ?? { service_type_id: log.service_type_id, name: log.service_type.name, total_cents: 0, log_count: 0 };
      t.total_cents += log.cost_cents;
      t.log_count += 1;
      byType.set(log.service_type_id, t);
    }
  }

  let running = 0;
  const cumulative = [...byDate.keys()].sort().map((date) => ({ date, cumulative_cents: (running += byDate.get(date)!) }));
  const distance =
    vehicle.initial_mileage != null && vehicle.current_mileage != null ? Math.max(0, vehicle.current_mileage - vehicle.initial_mileage) : null;

  return {
    total_cents: total,
    this_year_cents: thisYear,
    log_count: logs.length,
    average_cents: logs.length ? Math.round(total / logs.length) : 0,
    distance_km: distance,
    cost_per_km_cents: distance && logs.length ? total / distance : null,
    last_service_date: last,
    days_since_last_service: last ? daysBetweenISO(last, today) : null,
    top_service_types: [...byType.values()]
      .filter((t) => t.total_cents > 0)
      .sort((a, b) => b.total_cents - a.total_cents || a.name.localeCompare(b.name))
      .slice(0, 6),
    cumulative,
  };
}

/** Items grouped by calendar month ("March 2026"), keeping the order given. */
export function groupByMonth<T extends { date: string }>(items: readonly T[]): { month: string; items: T[] }[] {
  const groups: { key: string; month: string; items: T[] }[] = [];
  for (const item of items) {
    const key = item.date.slice(0, 7);
    let g = groups[groups.length - 1];
    if (!g || g.key !== key) groups.push((g = { key, month: formatMonthISO(item.date), items: [] }));
    g.items.push(item);
  }
  return groups.map(({ month, items }) => ({ month, items }));
}

/** Whether a visit matches an Activity search: its shop, notes or a service type name. */
export function visitMatches(
  visit: { shop?: string | null; notes?: string | null; items: readonly { notes?: string | null; service_type?: { name: string } | null }[] },
  search: string,
): boolean {
  const q = search.trim().toLowerCase();
  if (!q) return true;
  const has = (s: string | null | undefined) => !!s && s.toLowerCase().includes(q);
  return has(visit.shop) || has(visit.notes) || visit.items.some((i) => has(i.notes) || has(i.service_type?.name));
}
