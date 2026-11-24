import { test } from "node:test";
import assert from "node:assert/strict";
import { changeFromLastYear, summariseYear } from "../src/maintenance/year.ts";
import { overviewRows } from "../src/maintenance/overview.ts";
import type { UpcomingMaintenanceItemData } from "../src/types.ts";

const log = (id: string, date: string, mileage: number, cost_cents: number, name: string | null, event_id: string | null = null) =>
  ({ id, date, mileage, cost_cents, event_id, service_type: name ? { name } : null });
const fill = (id: string, date: string, mileage: number, litres: number, cost_cents: number, full_tank = true) =>
  ({ id, date, mileage, volume_ml: litres * 1000, cost_cents, full_tank });

const vehicle = {
  initial_mileage: 40000,
  acquisition_date: "2024-06-01",
  maintenance_logs: [
    log("l1", "2025-03-01", 50000, 20000, "Oil change"),
    log("l2", "2026-02-01", 58000, 6000, "Oil change", "e1"),
    log("l3", "2026-02-01", 58000, 4000, "Air filter", "e1"),
    log("l4", "2026-09-01", 66000, 30000, "Tyres"),
  ],
  odometer_readings: [{ date: "2025-12-20", mileage: 57000 }],
  fuel_entries: [fill("f0", "2025-12-28", 57200, 40, 7000), fill("f1", "2026-01-20", 57800, 36, 6400), fill("f2", "2026-03-01", 58400, 30, 5500)],
};

test("a year in review: spent, visits, fuel, distance, cost per km, consumption, top service", () => {
  const y = summariseYear(vehicle, 2026, 2026);
  assert.equal(y.spent_cents, 40000);
  assert.equal(y.last_year_spent_cents, 20000);
  assert.equal(y.visits, 2, "two logs of one visit and a log on its own");
  assert.equal(y.fuel_spent_cents, 11900);
  assert.equal(y.last_year_fuel_spent_cents, 7000);
  assert.equal(y.fuel_volume_ml, 66000);
  assert.equal(y.distance_km, 66000 - 57200, "from the last reading before the year to the highest in it");
  assert.equal(y.maintenance_per_km_cents, 40000 / 8800);
  // The first stretch starts at last year's full tank: 36 L over 600 km, then 30 L over 600 km.
  assert.ok(Math.abs((y.average_l_per_100km ?? 0) - 66 / 1200 * 100) < 1e-9);
  assert.deepEqual(y.top_service, { name: "Tyres", total_cents: 30000 });
  assert.deepEqual(y.years, [2026, 2025]);
});

test("a reading below the starting odometer (a typo) doesn't stretch the year's distance", () => {
  const typo = { ...vehicle, maintenance_logs: [...vehicle.maintenance_logs, log("l5", "2026-04-01", 258, 0, "Battery")] };
  assert.equal(summariseYear(typo, 2026, 2026).distance_km, 66000 - 57200);
});

test("an empty year has zeros, not errors; change against last year reads in words", () => {
  const y = summariseYear(vehicle, 2023, 2026);
  assert.deepEqual([y.spent_cents, y.visits, y.distance_km, y.top_service, y.average_l_per_100km], [0, 0, null, null, null]);
  assert.equal(changeFromLastYear(40000, 20000), "+100% on last year");
  assert.equal(changeFromLastYear(9000, 10000), "−10% on last year");
  assert.equal(changeFromLastYear(5, 5), "Same as last year");
  assert.equal(changeFromLastYear(5, 0), null);
});

test("the overview list: filters and sorts over the engine's items and the logged history", () => {
  const item = (id: string, name: string, status: UpcomingMaintenanceItemData["status"]): UpcomingMaintenanceItemData =>
    ({ serviceTypeId: id, serviceTypeName: name, status, message: status });
  const items = [item("a", "Brakes", "Overdue"), item("b", "Oil", "Upcoming"), item("c", "Belt", "NeverDone"), item("d", "Air filter", "OK")];
  const summaries = [
    { service_type_id: "a", service_type_name: "Brakes", log_count: 1, last_log_date: "2024-01-01", last_log_mileage: 1, total_cost_cents: 100 },
    { service_type_id: "b", service_type_name: "Oil", log_count: 3, last_log_date: "2026-01-01", last_log_mileage: 1, total_cost_cents: 900 },
    { service_type_id: "d", service_type_name: "Air filter", log_count: 1, last_log_date: "2025-06-01", last_log_mileage: 1, total_cost_cents: 300 },
    { service_type_id: "x", service_type_name: "Car wash", log_count: 2, last_log_date: "2026-02-01", last_log_mileage: 1, total_cost_cents: 50 },
  ];
  const ids = (f: Parameters<typeof overviewRows>[2], s: Parameters<typeof overviewRows>[3]) => overviewRows(items, summaries, f, s).map((r) => r.serviceTypeId);
  assert.deepEqual(ids("all", "due"), ["a", "b", "c", "d", "x"], "most urgent first; one logged without an interval last");
  assert.deepEqual(ids("due", "due"), ["a", "b"]);
  assert.deepEqual(ids("done", "last"), ["x", "b", "d", "a"]);
  assert.deepEqual(ids("never", "name"), ["c"]);
  assert.deepEqual(ids("all", "spent"), ["b", "d", "a", "x", "c"]);
  assert.equal(overviewRows(items, summaries).find((r) => r.serviceTypeId === "x")?.message, "No interval set");
});
