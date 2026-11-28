import { test } from "node:test";
import assert from "node:assert/strict";
import {
  drivingPace,
  forecastSpending,
  fuelTrend,
  garageTimeline,
  lastMonths,
  logSummaries,
  monthLabel,
  monthlyActivity,
  projectDueDates,
  spendingByPlace,
  spendingByYear,
  spendingByZone,
  summariseGarage,
} from "../src/insights.ts";

const oil = { name: "Oil Change", slug: "oil-change" };
const pads = { name: "Brake Pad Replacement (Front)", slug: "brake-pads-front" };
const log = (date: string, mileage: number, cost_milli: number, type: { name: string; slug: string } | null, id = type?.slug ?? null) =>
  ({ date, mileage, cost_milli, service_type_id: id, service_type: type });
const fill = (id: string, date: string, mileage: number, litres: number, cost_milli: number, station: string | null = null, full_tank = true) =>
  ({ id, date, mileage, volume_ml: litres * 1000, cost_milli, full_tank, station });

const vehicle = {
  initial_mileage: 100000,
  acquisition_date: "2025-01-01",
  maintenance_logs: [
    log("2025-06-01", 105000, 8000, oil),
    log("2026-01-10", 110000, 9000, oil),
    log("2026-03-05", 111500, 30000, pads),
    log("2026-03-06", 258, 0, null), // a typo below the starting odometer
  ],
  odometer_readings: [{ date: "2026-02-01", mileage: 111000 }],
  fuel_entries: [
    fill("f1", "2026-02-10", 111200, 40, 10000, "Ola"),
    fill("f2", "2026-03-01", 111800, 30, 7800, "ola "),
    fill("f3", "2026-03-20", 112400, 36, 9000, "Shell"),
  ],
  interval_overrides: [],
};
const today = "2026-03-31";

test("months: the last twelve, labelled, January shows its year", () => {
  assert.deepEqual(lastMonths("2026-03-15", 3), ["2026-01", "2026-02", "2026-03"]);
  assert.deepEqual(lastMonths("2026-01-15", 2), ["2025-12", "2026-01"]);
  assert.equal(monthLabel("2026-01"), "Jan 26");
  assert.equal(monthLabel("2026-03"), "Mar");
});

test("month by month: maintenance, fuel and distance (typos below the start ignored)", () => {
  const m = monthlyActivity(vehicle, today, 3);
  assert.deepEqual(m.map((r) => r.month), ["2026-01", "2026-02", "2026-03"]);
  assert.deepEqual(m.map((r) => r.maintenance_milli), [9000, 0, 30000]);
  assert.deepEqual(m.map((r) => r.fuel_milli), [0, 10000, 16800]);
  assert.deepEqual(m.map((r) => r.distance_km), [5000, 1200, 1200]);
});

test("fuel trend: consumption at each closing full tank, price at each fill-up", () => {
  const t = fuelTrend(vehicle.fuel_entries);
  assert.equal(t.consumption.length, 2);
  assert.equal(t.consumption[0].date, "2026-03-01");
  assert.ok(Math.abs(t.consumption[0].l_per_100km - 5) < 1e-9, "30 L over 600 km");
  assert.equal(t.price.length, 3);
  assert.equal(t.price[0].micro_per_litre, 250_000, "10 (10000 thousandths) for 40 L");
});

test("pace from the last year's odometer points; projected due dates take the earlier limit", () => {
  const pace = drivingPace(vehicle, today)!;
  // 2025-06-01 at 105,000 to 2026-03-20 at 112,400: 7,400 km over 292 days.
  assert.equal(pace.since, "2025-06-01");
  assert.ok(Math.abs(pace.km_per_day - 7400 / 292) < 1e-9);
  assert.equal(drivingPace({ ...vehicle, maintenance_logs: [], odometer_readings: [], fuel_entries: [] }, today), null);

  const items = [
    { serviceTypeId: "oil-change", serviceTypeName: "Oil Change", status: "OK" as const, message: "", details: { byDate: { due: "2026-07-09", remainingDays: 100 }, byMileage: { due: 118000, remainingKm: 5600 } } },
    { serviceTypeId: "brake-pads-front", serviceTypeName: "Brake Pad Replacement (Front)", status: "Overdue" as const, message: "", details: { byMileage: { due: 112000, remainingKm: -400 } } },
    { serviceTypeId: "none", serviceTypeName: "No limits", status: "NoInterval" as const, message: "" },
    { serviceTypeId: "new", serviceTypeName: "Never done", status: "NeverDone" as const, message: "", details: { byDate: { due: "2026-01-01", remainingDays: -89 } } },
  ];
  const due = projectDueDates(items, pace, today);
  assert.deepEqual(due.map((d) => [d.name, d.date, d.by]), [
    ["Brake Pad Replacement (Front)", today, "distance"],
    ["Oil Change", "2026-07-09", "date"], // 5,600 km at ~25 km a day is ~222 days, after the date
  ]);

  const types = [
    { id: "oil-change", name: "Oil Change", recommended_interval_km: 8000, recommended_interval_days: 180 },
    { id: "brake-pads-front", name: "Brake Pad Replacement (Front)", recommended_interval_km: 64000, recommended_interval_days: null },
  ];
  const f = forecastSpending(vehicle, types, due, pace, today, 12);
  // Oil: Jul 9, then every 180 days: Jan 5 (within a year of Mar 31) = 2 times at its average 8,500.
  assert.deepEqual(f.items.map((i) => [i.name, i.times, i.cents]), [["Brake Pad Replacement (Front)", 1, 30000], ["Oil Change", 2, 17000]]);
  assert.equal(f.total_milli, 47000);
});

test("past its distance a service is due now, even without a pace", () => {
  const items = [{ serviceTypeId: "c", serviceTypeName: "Coolant", status: "Overdue" as const, message: "", details: { byDate: { due: "2029-01-01", remainingDays: 1000 }, byMileage: { due: 1, remainingKm: -9657 } } }];
  assert.deepEqual(projectDueDates(items, null, today).map((d) => [d.date, d.by]), [[today, "distance"]]);
});

test("where the money goes: by part of the vehicle, by garage and station (names without case)", () => {
  const z = spendingByZone(vehicle);
  assert.deepEqual(z.map((r) => [r.zone, r.total_milli]), [["wheels", 30000], ["engine", 17000]]);
  const p = spendingByPlace([{ shop: "Brahim Store", total_cost_milli: 200 }, { shop: "brahim store ", total_cost_milli: 100 }, { shop: null, total_cost_milli: 5 }], vehicle.fuel_entries);
  assert.deepEqual(p.garages, [{ name: "Brahim Store", total_milli: 300, visits: 2 }]);
  assert.deepEqual(p.stations.map((s) => [s.name, s.total_milli, s.visits]), [["Ola", 17800, 2], ["Shell", 9000, 1]]);
});

test("the garage: this year per vehicle, cost per km, and one timeline", () => {
  const g = summariseGarage([
    { ...vehicle, id: "a", make: "Peugeot", model: "206", current_mileage: 112400 },
    { ...vehicle, id: "b", make: "Ford", model: "Fiesta", current_mileage: null, maintenance_logs: [], fuel_entries: [] },
  ], today);
  assert.deepEqual(g.vehicles.map((v) => v.name), ["Peugeot 206", "Ford Fiesta"]);
  assert.equal(g.vehicles[0].year_maintenance_milli, 39000);
  assert.equal(g.vehicles[0].year_fuel_milli, 26800);
  assert.ok(Math.abs(g.vehicles[0].cost_per_km_milli! - (47000 + 26800) / 12400) < 1e-9);
  assert.equal(g.vehicles[1].cost_per_km_milli, null);
  assert.equal(g.year_total_milli, 65800);
  const t = garageTimeline([
    { vehicleId: "a", vehicle: "Peugeot 206", due: [{ serviceTypeId: "x", name: "Oil", status: "OK", date: "2026-05-01", by: "date" }] },
    { vehicleId: "b", vehicle: "Ford Fiesta", due: [{ serviceTypeId: "y", name: "Pads", status: "Overdue", date: "2026-03-31", by: "distance" }] },
  ]);
  assert.deepEqual(t.map((d) => d.vehicle), ["Ford Fiesta", "Peugeot 206"]);
});

test("log summaries: latest date and highest mileage per service type", () => {
  assert.deepEqual(logSummaries(vehicle.maintenance_logs), [
    { service_type_id: "oil-change", last_log_date: "2026-01-10", last_log_mileage: 110000 },
    { service_type_id: "brake-pads-front", last_log_date: "2026-03-05", last_log_mileage: 111500 },
  ]);
});

test("spending by year: newest first, empty years kept, future logs left out", () => {
  const v = { maintenance_logs: [log("2023-05-01", 1, 5000, oil), log("2025-02-01", 2, 3000, oil), log("2025-09-01", 3, 2000, pads), log("2027-01-01", 4, 999, oil)] };
  assert.deepEqual(spendingByYear(v, "2026-03-30"), [
    { year: 2026, total_milli: 0, log_count: 0 },
    { year: 2025, total_milli: 5000, log_count: 2 },
    { year: 2024, total_milli: 0, log_count: 0 },
    { year: 2023, total_milli: 5000, log_count: 1 },
  ]);
  assert.deepEqual(spendingByYear({ maintenance_logs: [] }, "2026-03-30"), []);
});
