import { test } from "node:test";
import assert from "node:assert/strict";
import { groupByMonth, summariseCosts, visitMatches } from "../src/maintenance/costs.ts";
import { formatDaysAgo } from "../src/dates.ts";

const oil = { name: "Oil change" };
const tyres = { name: "Tyres" };
const log = (date: string, cost_cents: number, type?: { id: string; t: { name: string } }) => ({
  date, cost_cents, service_type_id: type?.id ?? null, service_type: type?.t ?? null,
});

test("a vehicle's costs: totals, this year, average, per km, by service type, running total", () => {
  const s = summariseCosts(
    {
      initial_mileage: 10000,
      current_mileage: 30000,
      maintenance_logs: [
        log("2026-03-01", 6000, { id: "oil", t: oil }),
        log("2025-11-01", 40000, { id: "tyres", t: tyres }),
        log("2025-11-01", 5000, { id: "oil", t: oil }),
        log("2025-02-01", 0),
      ],
    },
    "2026-06-01",
  );
  assert.equal(s.total_cents, 51000);
  assert.equal(s.this_year_cents, 6000);
  assert.equal(s.log_count, 4);
  assert.equal(s.average_cents, 12750);
  assert.equal(s.distance_km, 20000);
  assert.equal(s.cost_per_km_cents, 51000 / 20000);
  assert.equal(s.last_service_date, "2026-03-01");
  assert.equal(s.days_since_last_service, 92);
  assert.deepEqual(s.top_service_types.map((t) => [t.name, t.total_cents, t.log_count]), [["Tyres", 40000, 1], ["Oil change", 11000, 2]]);
  assert.deepEqual(s.cumulative, [
    { date: "2025-02-01", cumulative_cents: 0 },
    { date: "2025-11-01", cumulative_cents: 45000 },
    { date: "2026-03-01", cumulative_cents: 51000 },
  ]);
});

test("without a starting odometer or logs there is no cost per km", () => {
  const none = summariseCosts({ initial_mileage: null, current_mileage: 5000, maintenance_logs: [log("2026-01-01", 100)] }, "2026-06-01");
  assert.equal(none.cost_per_km_cents, null);
  const empty = summariseCosts({ initial_mileage: 0, current_mileage: 5000, maintenance_logs: [] }, "2026-06-01");
  assert.deepEqual([empty.cost_per_km_cents, empty.average_cents, empty.last_service_date, empty.days_since_last_service], [null, 0, null, null]);
});

test("activity is grouped by month in the order given, and searched by shop, notes or service type", () => {
  const groups = groupByMonth([{ date: "2026-03-20" }, { date: "2026-03-01" }, { date: "2026-01-05" }]);
  assert.deepEqual(groups.map((g) => g.items.length), [2, 1]);
  assert.match(groups[0].month, /2026/);
  const visit = { shop: "Main Street Auto", notes: null, items: [{ notes: "5W-30", service_type: oil }] };
  for (const q of ["", "main", "5w", "OIL"]) assert.ok(visitMatches(visit, q), q);
  assert.ok(!visitMatches(visit, "brakes"));
});

test("days since read as words", () => {
  assert.deepEqual([0, 1, 12].map(formatDaysAgo), ["Today", "Yesterday", "12 days ago"]);
});
