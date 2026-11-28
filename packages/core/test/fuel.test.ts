import { test } from "node:test";
import assert from "node:assert/strict";
import { computeFuelStats, type FuelFillUp } from "../src/fuel/consumption.ts";
import { openRepository } from "../src/db/open.ts";
import { parseBackup } from "../src/backup/format.ts";
import { computeUpcomingMaintenance } from "../src/maintenance/upcoming.ts";
import { matchPlaces } from "../src/places.ts";
import { fuelTypeLabel, vehicleFuelType } from "../src/fuel/types.ts";
import { odometerRecords, ValidationError } from "../src/validation.ts";
import {
  formatConsumption,
  formatUnitPrice,
  formatVolume,
  fuelPriceOf,
  fuelPriceToInput,
  parseFuelPrice,
  volumeFromCost,
  parseVolume,
  toDisplayConsumption,
  volumeToInput,
} from "../src/units.ts";
import { openTestDb } from "./helpers/sqlite.ts";

const TODAY = "2026-06-01";
let wall = 1_779_000_000_000;
const clock = () => wall++;

async function freshRepo() {
  const db = openTestDb();
  return { db, ...(await openRepository(db, clock, { today: () => TODAY })) };
}

let n = 0;
/** Each fill-up a day after the one before, unless a date is given. */
const fill = (mileage: number, litres: number, over: Partial<FuelFillUp> = {}): FuelFillUp => ({
  id: `f${String(++n).padStart(3, "0")}`,
  date: `2026-01-01T${String(n).padStart(4, "0")}`, // sorts like a later day, never shown
  mileage,
  volume_ml: Math.round(litres * 1000),
  cost_milli: Math.round(litres * 180),
  full_tank: true,
  ...over,
});
const close = (actual: number | null | undefined, expected: number) => {
  assert.ok(actual != null && Math.abs(actual - expected) < 1e-9, `${actual} ≈ ${expected}`);
};

// ── the engine ─────────────────────────────────────────────────────────────────────────────

test("no fill-ups, or a single one, give no consumption", () => {
  const none = computeFuelStats([]);
  assert.equal(none.average_l_per_100km, null);
  assert.equal(none.fill_ups, 0);
  const one = computeFuelStats([fill(1000, 40)]);
  assert.equal(one.average_l_per_100km, null);
  assert.equal(one.last_l_per_100km, null);
  assert.equal(one.total_volume_ml, 40000);
  assert.equal(one.consumption.size, 0);
});

test("full tank to full tank: the fuel of the second fill-up over the distance between them", () => {
  const a = fill(10000, 45);
  const b = fill(10600, 36);
  const s = computeFuelStats([b, a]); // any input order
  close(s.consumption.get(b.id), 6); // 36 L over 600 km
  assert.equal(s.consumption.has(a.id), false, "the first full tank only starts measuring");
  close(s.average_l_per_100km, 6);
  close(s.last_l_per_100km, 6);
  assert.equal(s.measured_km, 600);
  close(s.cost_per_km_milli, (36 * 180) / 600);
  assert.equal(s.total_cost_milli, 45 * 180 + 36 * 180);
});

test("partial fills are added to the next full tank", () => {
  const a = fill(0, 50);
  const p = fill(300, 20, { full_tank: false });
  const b = fill(800, 30);
  const s = computeFuelStats([a, p, b]);
  assert.equal(s.consumption.has(p.id), false);
  close(s.consumption.get(b.id), 50 / 800 * 100); // 20 + 30 L over 800 km
});

test("the average is total fuel over total distance, not the mean of the readings", () => {
  const s = computeFuelStats([fill(0, 40), fill(100, 10), fill(1100, 50)]);
  // 10 L/100 km over 100 km, then 5 L/100 km over 1000 km: 60 L over 1100 km.
  close(s.average_l_per_100km, 60 / 1100 * 100);
  close(s.last_l_per_100km, 5);
});

test("a missed fill-up leaves that stretch out and measuring starts again", () => {
  const a = fill(0, 40);
  const missed = fill(900, 35, { missed_previous: true });
  const c = fill(1400, 30);
  const s = computeFuelStats([a, missed, c]);
  assert.equal(s.consumption.has(missed.id), false, "the fuel of the missing fill-up is unknown");
  close(s.consumption.get(c.id), 6);
  assert.equal(s.measured_km, 500);
});

test("a missed partial fill also breaks the stretch until the next full tank", () => {
  const a = fill(0, 40);
  const p = fill(200, 10, { full_tank: false, missed_previous: true });
  const b = fill(700, 30);
  const c = fill(1200, 25);
  const s = computeFuelStats([a, p, b, c]);
  assert.equal(s.consumption.has(b.id), false);
  close(s.consumption.get(c.id), 5);
});

test("an odometer that doesn't go up gives no reading and no division by zero", () => {
  const a = fill(5000, 40);
  const same = fill(5000, 30);
  const lower = fill(4000, 30);
  const s = computeFuelStats([a, same, lower]);
  assert.equal(s.consumption.size, 0);
  assert.equal(s.average_l_per_100km, null);
  assert.equal(s.cost_per_km_milli, null);
});

test("a replaced odometer starts a new stretch instead of giving a nonsense reading", () => {
  const a = fill(180000, 40, { date: "2026-01-01" });
  const b = fill(180600, 36, { date: "2026-01-10" });
  const c = fill(500, 40, { date: "2026-02-01" }); // new odometer
  const d = fill(1100, 30, { date: "2026-02-10" });
  const s = computeFuelStats([d, c, b, a]);
  assert.deepEqual([...s.consumption.keys()].sort(), [b.id, d.id].sort());
  close(s.consumption.get(b.id), 6);
  close(s.consumption.get(d.id), 5);
  close(s.last_l_per_100km, 5);
  close(s.average_l_per_100km, 66 / 1200 * 100);
});

test("fill-ups on the same day are taken in odometer order", () => {
  const a = fill(1000, 40, { date: "2026-03-01" });
  const b = fill(1500, 30, { date: "2026-03-01" });
  close(computeFuelStats([b, a]).consumption.get(b.id), 6);
});

// ── display ────────────────────────────────────────────────────────────────────────────────

test("volumes parse and show in litres and gallons", () => {
  assert.equal(parseVolume("42.5", "l"), 42500);
  assert.equal(parseVolume("42,5", "l"), 42500);
  assert.equal(parseVolume("10", "gal_us"), 37854);
  assert.equal(parseVolume("10", "gal_uk"), 45461);
  for (const bad of ["", "0", "-3", "abc", "1.2.3"]) assert.equal(parseVolume(bad, "l"), null, bad);
  assert.equal(volumeToInput(42500, "l"), "42.5");
  assert.equal(volumeToInput(0, "l"), "");
  assert.match(formatVolume(42500, "l"), /^42[.,]50 L$/);
});

test("consumption reads as L/100 km or miles per gallon", () => {
  assert.match(formatConsumption(6.4, "l"), /^6[.,]4 L\/100 km$/);
  // 235.215 / (L/100 km) is the usual US conversion.
  assert.ok(Math.abs(toDisplayConsumption(10, "gal_us") - 23.5215) < 0.001);
  assert.ok(Math.abs(toDisplayConsumption(10, "gal_uk") - 28.2481) < 0.001);
  assert.match(formatConsumption(10, "gal_us"), /mpg \(US\)$/);
  assert.match(formatUnitPrice(74250, 40000, "EUR", "l"), /1[.,]856.*\/L$/);
});

// ── the repository ─────────────────────────────────────────────────────────────────────────

test("fill-ups are added, listed newest first, feed the odometer, and are deleted as tombstones", async () => {
  const { db, repo } = await freshRepo();
  const v = await repo.createVehicle({ make: "Renault", model: "Clio", year: 2018, initial_mileage: 30000 });

  const a = await repo.addFuelEntry(v.id, {
    date: "2026-02-01", mileage: 41000, volume_ml: 40000, cost_milli: 7200, full_tank: true, station: "  Shell\tA6 ", notes: "  ",
  });
  assert.deepEqual(a, {
    id: a.id, vehicle_id: v.id, date: "2026-02-01", mileage: 41000, volume_ml: 40000, cost_milli: 7200,
    full_tank: true, missed_previous: false, station: "Shell A6", notes: null,
  });
  const b = await repo.addFuelEntry(v.id, { date: "2026-03-01", mileage: 41700, volume_ml: 42000, cost_milli: 7500, full_tank: false, missed_previous: true });
  assert.deepEqual([b.full_tank, b.missed_previous], [false, true]);

  const read = (await repo.getVehicleById(v.id))!;
  assert.deepEqual(read.fuel_entries.map((f) => f.id), [b.id, a.id]);
  assert.equal(read.current_mileage, 41700, "the pump odometer is the newest known mileage");
  assert.deepEqual(odometerRecords(read, { fuelEntryId: b.id }), [{ date: "2026-02-01", mileage: 41000 }]);

  await repo.deleteFuelEntry(b.id);
  assert.deepEqual((await repo.getFuelEntries(v.id)).map((f) => f.id), [a.id]);
  const [row] = await db.all<{ deleted_at: string | null }>("SELECT deleted_at FROM fuel_entries WHERE id = ?", [b.id]);
  assert.notEqual(row.deleted_at, null);

  await repo.deleteVehicle(v.id);
  const live = await db.all("SELECT id FROM fuel_entries WHERE deleted_at IS NULL");
  assert.equal(live.length, 0, "deleting the vehicle deletes its fill-ups");
});

test("fill-ups are validated like other history", async () => {
  const { repo } = await freshRepo();
  const v = await repo.createVehicle({ make: "Fiat", model: "Panda", year: 2020 });
  const ok = { date: "2026-01-10", mileage: 1000, volume_ml: 30000, cost_milli: 5000, full_tank: true };
  const bad = async (over: Record<string, unknown>, field: string) => {
    await assert.rejects(repo.addFuelEntry(v.id, { ...ok, ...over } as typeof ok), (e: unknown) => {
      assert.ok(e instanceof ValidationError);
      assert.ok(field in e.fieldErrors, `${field} in ${JSON.stringify(e.fieldErrors)}`);
      return true;
    });
  };
  await bad({ date: "2026-06-02" }, "date"); // after today
  await bad({ date: "2018-12-31" }, "date"); // before the model year allows
  await bad({ volume_ml: 0 }, "volume_ml");
  await bad({ volume_ml: 1_000_001 }, "volume_ml");
  await bad({ volume_ml: 12.5 }, "volume_ml");
  await bad({ cost_milli: -1 }, "cost_milli");
  await bad({ mileage: 2_000_001 }, "mileage");
  await bad({ station: "x".repeat(81) }, "station");
  await repo.addFuelEntry(v.id, ok);
});

test("a model year change checks fill-up dates too", async () => {
  const { repo } = await freshRepo();
  const v = await repo.createVehicle({ make: "Fiat", model: "Punto", year: 2010 });
  await repo.addFuelEntry(v.id, { date: "2012-05-01", mileage: 1000, volume_ml: 30000, cost_milli: 5000, full_tank: true });
  await assert.rejects(repo.updateVehicle(v.id, { year: 2015 }), ValidationError);
});

test("the volume unit follows the distance unit until the user picks one", async () => {
  const { repo } = await freshRepo();
  assert.equal((await repo.getPreferences()).volume_unit, "l");
  await repo.setPreference("distance_unit", "mi");
  assert.equal((await repo.getPreferences()).volume_unit, "gal_us");
  await repo.setPreference("volume_unit", "gal_uk");
  assert.equal((await repo.getPreferences()).volume_unit, "gal_uk");
  await assert.rejects(repo.setPreference("volume_unit", "barrels" as never), ValidationError);
});

test("fill-ups go into backups, follow the date range, and come back on import", async () => {
  const { repo } = await freshRepo();
  const v = await repo.createVehicle({ make: "Opel", model: "Corsa", vin: "W0L0SDL0866000001" });
  await repo.addFuelEntry(v.id, { date: "2026-01-05", mileage: 5000, volume_ml: 35000, cost_milli: 6100, full_tank: true, station: "Total" });
  await repo.addFuelEntry(v.id, { date: "2026-04-05", mileage: 5600, volume_ml: 33000, cost_milli: 5900, full_tank: false });

  const file = parseBackup(JSON.parse(JSON.stringify(await repo.exportBackup({}))));
  assert.equal(file.vehicles[0].fuel_entries.length, 2);
  const ranged = await repo.exportBackup({ start_date: "2026-03-01" });
  assert.deepEqual(ranged.vehicles[0].fuel_entries.map((f) => f.date), ["2026-04-05"]);
  const noHistory = await repo.exportBackup({ include_maintenance_logs: false });
  assert.deepEqual(noHistory.vehicles[0].fuel_entries, []);

  const other = await freshRepo();
  await other.repo.importBackup(file, { vehicles_to_add: [file.vehicles[0].id], conflict_resolutions: [] });
  const [imported] = await other.repo.getAllVehicles();
  assert.deepEqual(
    imported.fuel_entries.map((f) => [f.date, f.mileage, f.volume_ml, f.cost_milli, f.full_tank, f.station]),
    [["2026-04-05", 5600, 33000, 5900, false, null], ["2026-01-05", 5000, 35000, 6100, true, "Total"]],
  );
  assert.notEqual(imported.fuel_entries[0].id, (await repo.getFuelEntries(v.id))[0].id, "fresh local ids");
});

test("the due-date engine counts the pump odometer", () => {
  const items = computeUpcomingMaintenance({
    vehicle: { initial_mileage: 0, maintenance_logs: [], odometer_readings: [], fuel_entries: [{ mileage: 12000 }] },
    serviceTypeSummaries: [{ service_type_id: "t", last_log_date: "2026-05-01", last_log_mileage: 1000 }],
    allServiceTypes: [{ id: "t", name: "Oil change", recommended_interval_km: 10000 }],
    today: new Date(2026, 5, 1),
  });
  assert.equal(items[0].status, "Overdue");
});

test("a fill-up can be edited; only what changes is checked", async () => {
  const { db, repo } = await freshRepo();
  const v = await repo.createVehicle({ make: "Kia", model: "Picanto", year: 2019 });
  const f = await repo.addFuelEntry(v.id, { date: "2026-02-01", mileage: 20000, volume_ml: 30000, cost_milli: 5000, full_tank: true });
  const edited = await repo.updateFuelEntry(f.id, { volume_ml: 31500, full_tank: false, missed_previous: true, station: " BP " });
  assert.deepEqual(
    [edited.volume_ml, edited.full_tank, edited.missed_previous, edited.station, edited.mileage, edited.cost_milli],
    [31500, false, true, "BP", 20000, 5000],
  );
  await assert.rejects(repo.updateFuelEntry(f.id, { volume_ml: 0 }), ValidationError);
  await assert.rejects(repo.updateFuelEntry(f.id, { date: "2026-06-02" }), ValidationError);

  // An old row that breaks a newer rule stays editable for the fields that don't change.
  await db.run("UPDATE fuel_entries SET date = '2017-01-01' WHERE id = ?", [f.id]);
  const resent = await repo.updateFuelEntry(f.id, { date: "2017-01-01", mileage: 20000, volume_ml: 31500, cost_milli: 5100, full_tank: false });
  assert.equal(resent.cost_milli, 5100);
  await assert.rejects(repo.updateFuelEntry("nope", { cost_milli: 1 }), /no longer exists/);
});

test("an amount paid at a fixed price gives the litres, and the price is remembered and synced", async () => {
  // 20 dinars at 2.525 a litre: 7.921 L.
  const price = parseFuelPrice("2,525", "l")!;
  assert.equal(price, 2_525_000);
  assert.equal(volumeFromCost(20000, price), 7921);
  assert.equal(fuelPriceToInput(fuelPriceOf(20000, 7921), "l"), "2.525");
  assert.equal(fuelPriceToInput(price, "l"), "2.525");
  // Per gallon in, per gallon out.
  assert.equal(fuelPriceToInput(parseFuelPrice("3.50", "gal_us"), "gal_us"), "3.5");
  for (const bad of ["", "0", "abc", "-1"]) assert.equal(parseFuelPrice(bad, "l"), null, bad);
  assert.equal(volumeFromCost(0, price), null);

  const { db, repo } = await freshRepo();
  assert.equal(await repo.getFuelPrice("unleaded"), null);
  await repo.setFuelPrice("unleaded", 2_525_000);
  await repo.setFuelPrice("diesel", 2_050_000);
  assert.equal(await repo.getFuelPrice("unleaded"), 2_525_000);
  assert.equal(await repo.getFuelPrice("diesel"), 2_050_000, "one price per fuel type");
  assert.equal((await repo.getFuelPrices()).lpg, null);
  await assert.rejects(repo.setFuelPrice("lpg", 0), ValidationError);
  await assert.rejects(repo.setFuelPrice("lpg", 2.5), ValidationError);
  await repo.setFuelPrice("diesel", null);
  assert.equal(await repo.getFuelPrice("diesel"), null);
  assert.deepEqual(await repo.getPreferences(), { currency: "USD", distance_unit: "km", volume_unit: "l" }, "rows the other preferences don't see");

  // The single price an earlier version kept counts for every type without its own.
  await db.run("INSERT INTO preferences (key, value, updated_at, deleted_at, device_id) VALUES ('fuel_price', '1990000', '001700000000000-000000-x', NULL, 'x')");
  assert.equal(await repo.getFuelPrice("lpg"), 1_990_000);
  assert.equal(await repo.getFuelPrice("diesel"), null, "a price cleared on purpose stays cleared");
  assert.equal(await repo.getFuelPrice("unleaded"), 2_525_000);
  assert.deepEqual(await repo.getFuelPrices(), { unleaded: 2_525_000, unleaded_premium: null, diesel: null, diesel_premium: null, lpg: null }, "settings show only what was set");
  assert.equal(await repo.getFuelPrice("unleaded"), 2_525_000, "a type's own price wins");

  // Settings shows the old price while it exists, to correct or clear.
  assert.equal(await repo.getOldFuelPrice(), 1_990_000);
  await repo.setOldFuelPrice(2_100_000);
  assert.equal(await repo.getFuelPrice("lpg"), 2_100_000, "corrected: types without their own follow");
  await repo.setOldFuelPrice(null);
  assert.equal(await repo.getOldFuelPrice(), null);
  assert.equal(await repo.getFuelPrice("lpg"), null, "cleared: no more first guess from it");
});

test("a vehicle's fuel type is stored, validated, and unset counts as unleaded", async () => {
  const { repo } = await freshRepo();
  const v = await repo.createVehicle({ make: "Peugeot", model: "208", fuel_type: "diesel_premium" });
  assert.equal(v.fuel_type, "diesel_premium");
  const unset = await repo.createVehicle({ make: "Peugeot", model: "301" });
  assert.equal(unset.fuel_type, null);
  assert.equal(vehicleFuelType(unset), "unleaded");
  assert.equal(fuelTypeLabel("diesel_premium"), "Premium diesel (Gasoil 50)");
  assert.equal(fuelTypeLabel("hydrogen"), "Fuel", "a type from a newer app still reads");
  await assert.rejects(repo.createVehicle({ make: "X", model: "Y", fuel_type: "kerosene" }), ValidationError);
  assert.equal((await repo.updateVehicle(unset.id, { fuel_type: "lpg" })).fuel_type, "lpg");
  const backup = parseBackup(JSON.parse(JSON.stringify(await repo.exportBackup({}))));
  assert.deepEqual(backup.vehicles.map((x) => x.fuel_type).sort(), ["diesel_premium", "lpg"]);
});

test("garages and stations used before are offered, most used first, one entry per name", async () => {
  const { repo } = await freshRepo();
  const v = await repo.createVehicle({ make: "Kia", model: "Rio", year: 2019 });
  const fill = (date: string, mileage: number, station: string | null) =>
    repo.addFuelEntry(v.id, { date, mileage, volume_ml: 30000, cost_milli: 5000, full_tank: true, station });
  await fill("2026-01-01", 1000, "Total Lac");
  await fill("2026-02-01", 1500, "Shell");
  await fill("2026-03-01", 2000, "total lac");
  await fill("2026-04-01", 2500, null);
  assert.deepEqual(await repo.getPlaces("station"), ["total lac", "Shell"], "two uses beat one; written as last time");
  await repo.createServiceEvent(v.id, { date: "2026-03-05", mileage: 2100, shop: "Main Street Auto", items: [{ service_type_id: null, cost_milli: 1000 }] });
  assert.deepEqual(await repo.getPlaces("garage"), ["Main Street Auto"]);

  assert.deepEqual(matchPlaces(["total lac", "Shell", "Total Marsa"], "tot"), ["total lac", "Total Marsa"]);
  assert.deepEqual(matchPlaces(["total lac", "Shell"], "SHELL"), [], "an exact match needs no suggestion");
  assert.deepEqual(matchPlaces(["a", "b", "c"], "", 2), ["a", "b"]);
});
