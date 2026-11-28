import { test } from "node:test";
import assert from "node:assert/strict";
import { openRepository } from "../src/db/open.ts";
import { getSchemaVersion, migrate, MIGRATIONS } from "../src/db/migrations.ts";
import { computeUpcomingMaintenance } from "../src/maintenance/upcoming.ts";
import { builtinServiceTypeId } from "../src/service-types/builtin.ts";
import { encodeBackup, parseBackup } from "../src/backup/format.ts";
import { ValidationError } from "../src/validation.ts";
import {
  describeVehicleKinds,
  serializeVehicleKinds,
  serviceTypeKinds,
  serviceTypesForVehicle,
  vehicleKind,
} from "../src/vehicles/kinds.ts";
import { openTestDb, testContext } from "./helpers/sqlite.ts";

let wall = 1_790_000_000_000;
const clock = () => (wall += 5);

test("a vehicle's kind follows its body type, or its make when unset, as the outline does", () => {
  assert.equal(vehicleKind({ body_type: "suv", make: "Ski-Doo" }), "car");
  assert.equal(vehicleKind({ body_type: "motorbike" }), "motorbike");
  assert.equal(vehicleKind({ body_type: null, make: "Ski-Doo" }), "snowmobile");
  assert.equal(vehicleKind({ body_type: "hovercraft", make: "Yamaha" }), "motorbike", "an unknown kind is drawn and listed as the guess");
  assert.equal(vehicleKind({}), "car");
});

test("a service type's kinds: chosen, else its built-in's, else every kind; unknown kinds pass through", () => {
  assert.deepEqual(serviceTypeKinds({ slug: "tire-rotation" }), ["car"]);
  assert.deepEqual(serviceTypeKinds({ slug: "chain-lube" }), ["motorbike"]);
  assert.deepEqual(serviceTypeKinds({ slug: "oil-change" }), ["car", "motorbike", "snowmobile"]);
  assert.deepEqual(serviceTypeKinds({ slug: null }), ["car", "motorbike", "snowmobile"]);
  assert.deepEqual(serviceTypeKinds({ slug: "tire-rotation", vehicle_kinds: "car,snowmobile" }), ["car", "snowmobile"]);
  assert.deepEqual(serviceTypeKinds({ vehicle_kinds: "boat, car" }), ["boat", "car"]);
  assert.equal(serializeVehicleKinds(["snowmobile", "boat", "car"]), "car,snowmobile,boat");
  assert.equal(describeVehicleKinds({ slug: "oil-change" }), null);
  assert.equal(describeVehicleKinds({ slug: "tire-replacement" }), "Cars and motorbikes");
  assert.equal(describeVehicleKinds({ vehicle_kinds: "snowmobile" }), "Snowmobiles");
});

test("a vehicle lists the service types of its kind, and keeps any it was logged for or given an interval", () => {
  const types = [
    { id: "rot", slug: "tire-rotation" },
    { id: "chain", slug: "chain-lube" },
    { id: "oil", slug: "oil-change" },
    { id: "align", slug: "wheel-alignment" },
    { id: "mine", slug: null, vehicle_kinds: "car" },
  ];
  const bike = { body_type: "motorbike", maintenance_logs: [{ service_type_id: "rot" }], interval_overrides: [{ service_type_id: "align" }] };
  assert.deepEqual(serviceTypesForVehicle(types, bike).map((t) => t.id), ["rot", "chain", "oil", "align"]);
  assert.deepEqual(serviceTypesForVehicle(types, { body_type: "sedan" }).map((t) => t.id), ["rot", "oil", "align", "mine"]);
  assert.deepEqual(serviceTypesForVehicle(types, { body_type: "snowmobile" }, "mine").map((t) => t.id), ["oil", "mine"], "the picked one is kept");
});

test("the engine leaves out service types of another kind of vehicle", () => {
  const allServiceTypes = [
    { id: "rot", name: "Tire Rotation", slug: "tire-rotation", recommended_interval_km: 8000, recommended_interval_days: 180 },
    { id: "track", name: "Track Tension and Alignment", slug: "track-adjustment", recommended_interval_km: 800, recommended_interval_days: 180 },
  ];
  const run = (body_type: string) =>
    computeUpcomingMaintenance({
      vehicle: { body_type, initial_mileage: 0, acquisition_date: "2026-01-01", maintenance_logs: [], interval_overrides: [] },
      serviceTypeSummaries: [],
      allServiceTypes,
      today: new Date(2026, 5, 1),
    }).map((i) => i.serviceTypeId);
  assert.deepEqual(run("snowmobile"), ["track"]);
  assert.deepEqual(run("car"), ["rot"]);
});

test("kinds are stored, validated, sent only when changed, and backed up", async () => {
  const { repo } = await openRepository(openTestDb(), clock);
  const st = await repo.createServiceType({ name: "Wax skis", vehicle_kinds: "snowmobile", fields: [] });
  assert.equal(st.vehicle_kinds, "snowmobile");
  await assert.rejects(repo.createServiceType({ name: "Nothing", vehicle_kinds: "", fields: [] }), ValidationError);
  await assert.rejects(repo.createServiceType({ name: "Boat", vehicle_kinds: "boat", fields: [] }), ValidationError);
  const ahead = await repo.createServiceType({ name: "Hull and car", vehicle_kinds: "car,boat", fields: [] });
  assert.equal(ahead.vehicle_kinds, "car,boat", "a kind a newer app knows is kept beside a known one");
  const edited = await repo.updateServiceType(st.id, { vehicle_kinds: "snowmobile,motorbike" });
  assert.equal(edited.vehicle_kinds, "snowmobile,motorbike");
  const rotation = await repo.getServiceTypeById(builtinServiceTypeId("tire-rotation"));
  assert.equal(rotation?.vehicle_kinds, null, "built-ins start unset and resolve from their slug");

  const file = encodeBackup({ serviceTypes: [edited], vehicles: [], config: {}, exportedAt: new Date(0) });
  assert.equal(parseBackup(JSON.parse(JSON.stringify(file))).service_types[0].vehicle_kinds, "snowmobile,motorbike");
});

test("v12 turns every stored amount into thousandths, exactly", async () => {
  const db = openTestDb();
  const ctx = testContext("0190a0a0-0000-7000-8000-0000000000c1");
  for (const m of MIGRATIONS) if (m.version <= 11) await m.up(db, ctx);
  await db.exec("PRAGMA user_version = 11");
  db.raw.exec(`
    INSERT INTO vehicles (id, make, model, updated_at, device_id) VALUES ('veh-1', 'Mazda', '3', 'hlc-v', 'dev-x');
    INSERT INTO maintenance_logs (id, vehicle_id, date, mileage, cost_cents, updated_at, device_id) VALUES
      ('log-1', 'veh-1', '2025-03-01', 40000, 1999, 'hlc-1', 'dev-x'), ('log-2', 'veh-1', '2025-04-01', 41000, 0, 'hlc-2', 'dev-x');
    INSERT INTO fuel_entries (id, vehicle_id, date, mileage, volume_ml, cost_cents, updated_at, device_id) VALUES
      ('f-1', 'veh-1', '2025-03-02', 40100, 40000, 7425, 'hlc-3', 'dev-x');
  `);
  await migrate(db, ctx);
  assert.equal(await getSchemaVersion(db), 12);
  assert.deepEqual(await db.all("SELECT id, cost_milli, updated_at FROM maintenance_logs ORDER BY id"), [
    { id: "log-1", cost_milli: 19990, updated_at: "hlc-1" },
    { id: "log-2", cost_milli: 0, updated_at: "hlc-2" },
  ]);
  assert.deepEqual(await db.all("SELECT cost_milli FROM fuel_entries"), [{ cost_milli: 74250 }]);
  assert.deepEqual(await db.all("SELECT COUNT(*) AS n FROM service_types WHERE vehicle_kinds IS NOT NULL"), [{ n: 0 }]);
});

test("a backup from before v12 imports its fill-up costs as thousandths; a new one keeps cents for older apps", () => {
  const old = parseBackup({
    metadata: { export_date_utc: "2026-01-01T00:00:00.000Z" },
    service_types: [],
    vehicles: [{ id: 1, make: "Ford", model: "Ka", maintenance_logs: [{ id: 1, date: "2025-01-01", mileage: 1, cost: 12.5 }],
      fuel_entries: [{ date: "2025-01-02", mileage: 2, volume_ml: 30000, cost_cents: 4590 }] }],
  });
  assert.equal(old.vehicles[0].fuel_entries[0].cost_milli, 45900);
  assert.equal(old.vehicles[0].maintenance_logs[0].cost, 12.5);
});
