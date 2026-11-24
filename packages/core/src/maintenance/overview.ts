// The vehicle Overview list: every service type that matters to this vehicle (one with an interval,
// or one it has been logged for), with its due state and history, filtered and sorted the same way
// on both apps.

import type { Id, ServiceTypeLogSummary, UpcomingMaintenanceItemData } from "../types";

export type OverviewFilter = "all" | "due" | "done" | "never";
export type OverviewSort = "due" | "name" | "last" | "spent";

export const OVERVIEW_FILTERS: readonly { id: OverviewFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "due", label: "Due" },
  { id: "done", label: "Done before" },
  { id: "never", label: "Never done" },
];
export const OVERVIEW_SORTS: readonly { id: OverviewSort; label: string }[] = [
  { id: "due", label: "Due soonest" },
  { id: "name", label: "Name" },
  { id: "last", label: "Last done" },
  { id: "spent", label: "Most spent" },
];

export interface OverviewRow {
  serviceTypeId: Id;
  name: string;
  status: UpcomingMaintenanceItemData["status"];
  /** The engine's words ("Overdue by 12 days"), or "No interval set" for a type logged without one. */
  message: string;
  lastDate: string | null;
  lastMileage: number | null;
  logCount: number;
  totalCents: number;
}

const URGENCY: Record<OverviewRow["status"], number> = { Overdue: 0, Upcoming: 1, NeverDone: 2, OK: 3, NoInterval: 4 };

export function overviewRows(
  items: readonly UpcomingMaintenanceItemData[],
  summaries: readonly ServiceTypeLogSummary[],
  filter: OverviewFilter = "all",
  sort: OverviewSort = "due",
): OverviewRow[] {
  const bySummary = new Map(summaries.map((s) => [s.service_type_id, s]));
  const rows: OverviewRow[] = items.map((item, order) => {
    const s = bySummary.get(item.serviceTypeId);
    return {
      serviceTypeId: item.serviceTypeId,
      name: item.serviceTypeName,
      status: item.status,
      message: item.message,
      lastDate: s?.last_log_date ?? null,
      lastMileage: s?.last_log_mileage ?? null,
      logCount: s?.log_count ?? 0,
      totalCents: s?.total_cost_cents ?? 0,
      order,
    } as OverviewRow & { order: number };
  });
  // Logged for, but without an interval: the engine has no item for it.
  for (const s of summaries) {
    if (rows.some((r) => r.serviceTypeId === s.service_type_id)) continue;
    rows.push({
      serviceTypeId: s.service_type_id,
      name: s.service_type_name,
      status: "NoInterval",
      message: "No interval set",
      lastDate: s.last_log_date ?? null,
      lastMileage: s.last_log_mileage ?? null,
      logCount: s.log_count,
      totalCents: s.total_cost_cents,
      order: rows.length,
    } as OverviewRow & { order: number });
  }

  const kept = rows.filter((r) =>
    filter === "due" ? r.status === "Overdue" || r.status === "Upcoming"
      : filter === "done" ? r.logCount > 0
      : filter === "never" ? r.logCount === 0
      : true,
  );
  const order = (r: OverviewRow) => (r as OverviewRow & { order: number }).order;
  const byName = (a: OverviewRow, b: OverviewRow) => a.name.localeCompare(b.name);
  kept.sort((a, b) => {
    switch (sort) {
      case "name": return byName(a, b);
      case "last": return (b.lastDate ?? "").localeCompare(a.lastDate ?? "") || byName(a, b);
      case "spent": return b.totalCents - a.totalCents || byName(a, b);
      default: return URGENCY[a.status] - URGENCY[b.status] || order(a) - order(b); // the engine's own order within a bucket
    }
  });
  return kept.map((r) => {
    const { order: _o, ...row } = r as OverviewRow & { order: number };
    return row;
  });
}
