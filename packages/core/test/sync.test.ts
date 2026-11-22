import { test } from "node:test";
import assert from "node:assert/strict";
import { openRepository } from "../src/db/open.ts";
import { LATEST_SCHEMA_VERSION } from "../src/db/migrations.ts";
import { parseSyncFileName, syncFileName } from "../src/sync/files.ts";
import { SYNCED_TABLE_INFO } from "../src/sync/tables.ts";
import { getSyncProblem, SYNC_BLOCKED_TEXT, SYNC_WAITING_TEXT } from "../src/sync/status.ts";
import type { SyncTransport } from "../src/sync/transport.ts";
import { openTestDb, type TestDb } from "./helpers/sqlite.ts";

let wall = 1_770_000_000_000;
const clock = () => (wall += 7);

/** One shared "Drive" folder. */
function memoryDrive() {
  const files = new Map<string, { name: string; content: string }>();
  let next = 0;
  const transport: SyncTransport = {
    list: async () => [...files].map(([id, f]) => ({ id, name: f.name })),
    read: async (file) => {
      const f = files.get(file.id);
      if (!f) throw new Error(`404 ${file.name}`);
      return JSON.parse(f.content);
    },
    create: async (name, content) => {
      files.set(String(++next), { name, content: JSON.stringify(content) });
    },
    remove: async (file) => {
      files.delete(file.id);
    },
  };
  return { transport, names: () => [...files.values()].map((f) => f.name).sort() };
}

async function device(): Promise<{ db: TestDb } & Awaited<ReturnType<typeof openRepository>>> {
  const db = openTestDb();
  return { db, ...(await openRepository(db, clock)) };
}

/** Live rows of every synced table without sync bookkeeping, for comparing devices. */
async function liveState(db: TestDb) {
  const state: Record<string, unknown[]> = {};
  for (const { name, primaryKey } of SYNCED_TABLE_INFO) {
    const rows = await db.all<Record<string, unknown>>(
      `SELECT * FROM ${name} WHERE deleted_at IS NULL ORDER BY ${primaryKey.join(", ")}`,
    );
    state[name] = rows.map(({ updated_at: _u, device_id: _d, ...rest }) => rest);
  }
  return state;
}

test("changes made on one device reach another, and edits come back", async () => {
  const drive = memoryDrive();
  const a = await device();
  const b = await device();

  const v = await a.repo.createVehicle({ make: "Toyota", model: "Corolla", year: 2015, vin: "JTDBR32E720012345" });
  const [oil] = (await a.repo.getAllServiceTypes()).filter((st) => st.slug === "oil-change");
  const log = await a.repo.createMaintenanceLog(v.id, { date: "2025-01-10", mileage: 100000, cost_cents: 6000, service_type_id: oil.id });

  const pushed = await a.sync(drive.transport);
  assert.equal(pushed.downloaded, 0);
  assert.ok(pushed.uploaded > 0);

  const pulled = await b.sync(drive.transport);
  assert.equal(pulled.downloaded, 1);
  const onB = await b.repo.getVehicleById(v.id);
  assert.equal(onB?.maintenance_logs[0]?.id, log.id);

  await b.repo.updateMaintenanceLog(log.id, { cost_cents: 7500 });
  await b.sync(drive.transport);
  await a.sync(drive.transport);
  assert.equal((await a.repo.getLogById(log.id))?.cost_cents, 7500);
  assert.deepEqual(await liveState(a.db), await liveState(b.db));

  // Nothing new: nothing moves.
  const idle = await a.sync(drive.transport);
  assert.deepEqual(idle, { downloaded: 0, applied: 0, uploaded: 0, compacted: false, blocked: [], waiting: [] });
});

test("the newer of two concurrent edits wins on both devices", async () => {
  const drive = memoryDrive();
  const a = await device();
  const b = await device();
  const v = await a.repo.createVehicle({ make: "Honda", model: "Civic" });
  await a.sync(drive.transport);
  await b.sync(drive.transport);

  await a.repo.updateVehicle(v.id, { model: "Civic Si" });
  await b.repo.updateVehicle(v.id, { model: "Civic Type R" }); // later
  await a.sync(drive.transport);
  await b.sync(drive.transport);
  await a.sync(drive.transport);

  assert.equal((await a.repo.getVehicleById(v.id))?.model, "Civic Type R");
  assert.deepEqual(await liveState(a.db), await liveState(b.db));
});

test("the same VIN added on two devices becomes one vehicle with both histories", async () => {
  const drive = memoryDrive();
  const a = await device();
  const b = await device();
  const vin = "1HGCM82633A004352";
  const va = await a.repo.createVehicle({ make: "Honda", model: "Accord", vin });
  const vb = await b.repo.createVehicle({ make: "Honda", model: "Accord", vin: vin.toLowerCase() });
  const [tires] = (await a.repo.getAllServiceTypes()).filter((st) => st.slug === "tire-rotation");
  const la = await a.repo.createMaintenanceLog(va.id, { date: "2025-02-01", mileage: 50000, cost_cents: 2000 });
  const lb = await b.repo.createMaintenanceLog(vb.id, { date: "2025-03-01", mileage: 52000, cost_cents: 3000 });
  await b.repo.upsertIntervalOverride(vb.id, tires.id, { override_interval_km: 8000 });

  await a.sync(drive.transport);
  await b.sync(drive.transport);
  await a.sync(drive.transport);
  await b.sync(drive.transport);

  const keep = va.id < vb.id ? va.id : vb.id;
  for (const d of [a, b]) {
    const vehicles = await d.repo.getAllVehicles();
    assert.equal(vehicles.length, 1);
    assert.equal(vehicles[0].id, keep);
    assert.deepEqual(vehicles[0].maintenance_logs.map((l) => l.id).sort(), [la.id, lb.id].sort());
    assert.equal(vehicles[0].interval_overrides[0]?.override_interval_km, 8000);
  }
  assert.deepEqual(await liveState(a.db), await liveState(b.db));
});

test("custom service types with the same name are kept apart by renaming one", async () => {
  const drive = memoryDrive();
  const a = await device();
  const b = await device();
  const sa = await a.repo.createServiceType({ name: "Detailing", fields: [{ name: "Wax", field_type: "text" }] });
  const sb = await b.repo.createServiceType({ name: "Detailing", fields: [] });

  await a.sync(drive.transport);
  await b.sync(drive.transport);
  await a.sync(drive.transport);

  const renamed = sa.id > sb.id ? sa.id : sb.id;
  for (const d of [a, b]) {
    assert.equal((await d.repo.getServiceTypeById(renamed))?.name, "Detailing (2)");
    assert.equal((await d.repo.getServiceTypeById(renamed === sa.id ? sb.id : sa.id))?.name, "Detailing");
  }
  assert.deepEqual(await liveState(a.db), await liveState(b.db));
});

test("a log edited on one device while its vehicle is deleted on another ends up deleted", async () => {
  const drive = memoryDrive();
  const a = await device();
  const b = await device();
  const v = await a.repo.createVehicle({ make: "Mazda", model: "3" });
  const log = await a.repo.createMaintenanceLog(v.id, { date: "2025-04-01", mileage: 1000, cost_cents: 1000 });
  await a.sync(drive.transport);
  await b.sync(drive.transport);

  await a.repo.deleteVehicle(v.id);
  await b.repo.updateMaintenanceLog(log.id, { notes: "edited later" }); // newer than the delete
  await a.sync(drive.transport);
  await b.sync(drive.transport);
  await a.sync(drive.transport);

  for (const d of [a, b]) {
    assert.equal(await d.repo.getVehicleById(v.id), null);
    const [row] = await d.db.all<{ deleted_at: string | null }>("SELECT deleted_at FROM maintenance_logs WHERE id = ?", [log.id]);
    assert.notEqual(row.deleted_at, null);
  }
  assert.deepEqual(await liveState(a.db), await liveState(b.db));
});

test("compaction replaces change files with a snapshot a new device can start from", async () => {
  const drive = memoryDrive();
  const a = await device();
  const b = await device();
  const v = await a.repo.createVehicle({ make: "Ford", model: "Focus" });
  for (let i = 1; i <= 4; i++) {
    await a.repo.createMaintenanceLog(v.id, { date: `2025-05-0${i}`, mileage: 1000 * i, cost_cents: i * 100 });
    await a.sync(drive.transport, { compactAfter: 3 });
  }
  const own = drive.names().map(parseSyncFileName).filter((n) => n?.deviceId === a.deviceId);
  assert.deepEqual(own.map((n) => n!.kind).sort(), ["changes", "snapshot"]);

  const result = await b.sync(drive.transport);
  assert.equal(result.downloaded, 1); // the snapshot covers the change file written with it
  assert.equal((await b.repo.getVehicleById(v.id))?.maintenance_logs.length, 4);
  assert.deepEqual(await liveState(a.db), await liveState(b.db));
});

test("a file that needs a newer app is skipped and reported, and the rest still syncs", async () => {
  const drive = memoryDrive();
  const a = await device();
  await drive.transport.create(syncFileName({ kind: "changes", deviceId: "future-device", seq: 1 }), {
    format: "carbaddie-sync",
    version: 1,
    kind: "changes",
    device_id: "future-device",
    seq: 1,
    schema_version: LATEST_SCHEMA_VERSION + 1,
    min_reader: LATEST_SCHEMA_VERSION + 1,
    created_at: new Date().toISOString(),
    tables: {},
  });
  await a.repo.createVehicle({ make: "Ford", model: "Fiesta" });
  const result = await a.sync(drive.transport);
  assert.deepEqual(result.blocked, [{ deviceId: "future-device", needs: LATEST_SCHEMA_VERSION + 1 }]);
  assert.ok(result.uploaded > 0, "this device still pushes its own rows");
  // Not marked as read, so it is applied once the app is updated.
  const later = await a.sync(drive.transport, { readerVersion: LATEST_SCHEMA_VERSION + 1 });
  assert.equal(later.blocked.length, 0);
  assert.equal(later.downloaded, 1);
});

test("how the last sync went is kept for the apps to show, and a good sync clears it", async () => {
  const drive = memoryDrive();
  const a = await device();
  assert.equal(await getSyncProblem(a.repo), null, "nothing to report before any sync");

  const down: SyncTransport = {
    ...drive.transport,
    list: async () => {
      throw new Error("Google Drive listing failed (503)");
    },
  };
  await assert.rejects(a.sync(down), /503/);
  assert.deepEqual(await getSyncProblem(a.repo), { kind: "failed", text: "Last sync failed: Google Drive listing failed (503)" });

  await drive.transport.create(syncFileName({ kind: "changes", deviceId: "future-device", seq: 1 }), {
    format: "carbaddie-sync",
    version: 1,
    kind: "changes",
    device_id: "future-device",
    seq: 1,
    schema_version: LATEST_SCHEMA_VERSION + 1,
    min_reader: LATEST_SCHEMA_VERSION + 1,
    created_at: new Date().toISOString(),
    tables: {},
  });
  await a.sync(drive.transport);
  assert.deepEqual(await getSyncProblem(a.repo), { kind: "blocked", text: SYNC_BLOCKED_TEXT }, "the failure is cleared, the block shows");

  await a.sync(drive.transport, { readerVersion: LATEST_SCHEMA_VERSION + 1 }); // the app was updated
  assert.equal(await getSyncProblem(a.repo), null);
});

test("resetting sync state makes the next sync re-send everything", async () => {
  const drive = memoryDrive();
  const a = await device();
  await a.repo.createVehicle({ make: "Kia", model: "Rio" });
  const first = await a.sync(drive.transport);
  await a.resetSync();
  const fresh = memoryDrive();
  const again = await a.sync(fresh.transport);
  assert.equal(again.uploaded, first.uploaded);
});

test("odometer readings sync, and deleting the vehicle removes them on both devices", async () => {
  const drive = memoryDrive();
  const a = await device();
  const b = await device();
  const v = await a.repo.createVehicle({ make: "Renault", model: "Clio" });
  const reading = await a.repo.addOdometerReading(v.id, { date: "2025-06-01", mileage: 64000, note: "full tank" });
  await a.sync(drive.transport);
  await b.sync(drive.transport);

  const onB = await b.repo.getVehicleById(v.id);
  assert.deepEqual(onB?.odometer_readings, [reading]);
  assert.equal(onB?.current_mileage, 64000);

  // An edit on b reaches a; then a deletes the vehicle and its readings go with it everywhere.
  await b.repo.updateOdometerReading(reading.id, { mileage: 64100 });
  await b.sync(drive.transport);
  await a.sync(drive.transport);
  assert.equal((await a.repo.getOdometerReadings(v.id))[0]?.mileage, 64100);
  await a.repo.deleteVehicle(v.id);
  await a.sync(drive.transport);
  await b.sync(drive.transport);

  for (const d of [a, b]) {
    assert.equal(await d.repo.getVehicleById(v.id), null);
    const [row] = await d.db.all<{ deleted_at: string | null }>("SELECT deleted_at FROM odometer_readings WHERE id = ?", [reading.id]);
    assert.notEqual(row.deleted_at, null);
  }
  assert.deepEqual(await liveState(a.db), await liveState(b.db));
});

test("a reading added while its vehicle is deleted on another device ends up deleted", async () => {
  const drive = memoryDrive();
  const a = await device();
  const b = await device();
  const v = await a.repo.createVehicle({ make: "Dacia", model: "Duster" });
  await a.sync(drive.transport);
  await b.sync(drive.transport);

  await a.repo.deleteVehicle(v.id);
  const late = await b.repo.addOdometerReading(v.id, { date: "2025-07-01", mileage: 5000 });
  await a.sync(drive.transport);
  await b.sync(drive.transport);
  await a.sync(drive.transport);

  for (const d of [a, b]) {
    const [row] = await d.db.all<{ deleted_at: string | null }>("SELECT deleted_at FROM odometer_readings WHERE id = ?", [late.id]);
    assert.notEqual(row.deleted_at, null);
  }
  assert.deepEqual(await liveState(a.db), await liveState(b.db));
});

test("a VIN merge moves odometer readings to the surviving vehicle", async () => {
  const drive = memoryDrive();
  const a = await device();
  const b = await device();
  const vin = "WVWZZZ1JZXW000001";
  const va = await a.repo.createVehicle({ make: "VW", model: "Golf", vin });
  const vb = await b.repo.createVehicle({ make: "VW", model: "Golf", vin });
  const ra = await a.repo.addOdometerReading(va.id, { date: "2025-01-01", mileage: 90000 });
  const rb = await b.repo.addOdometerReading(vb.id, { date: "2025-02-01", mileage: 91500 });

  await a.sync(drive.transport);
  await b.sync(drive.transport);
  await a.sync(drive.transport);
  await b.sync(drive.transport);

  const keep = va.id < vb.id ? va.id : vb.id;
  for (const d of [a, b]) {
    const vehicles = await d.repo.getAllVehicles();
    assert.equal(vehicles.length, 1);
    assert.equal(vehicles[0].id, keep);
    assert.deepEqual(vehicles[0].odometer_readings.map((r) => r.id), [rb.id, ra.id]);
    assert.equal(vehicles[0].current_mileage, 91500);
  }
  assert.deepEqual(await liveState(a.db), await liveState(b.db));
});

test("a VIN merge moves fill-ups to the surviving vehicle, and a delete on one device removes them on the other", async () => {
  const drive = memoryDrive();
  const a = await device();
  const b = await device();
  const vin = "WVWZZZ1JZXW000002";
  const va = await a.repo.createVehicle({ make: "VW", model: "Polo", vin });
  const vb = await b.repo.createVehicle({ make: "VW", model: "Polo", vin });
  const fa = await a.repo.addFuelEntry(va.id, { date: "2025-01-01", mileage: 90000, volume_ml: 40000, cost_cents: 7000, full_tank: true });
  const fb = await b.repo.addFuelEntry(vb.id, { date: "2025-02-01", mileage: 90600, volume_ml: 36000, cost_cents: 6500, full_tank: true });

  await a.sync(drive.transport);
  await b.sync(drive.transport);
  await a.sync(drive.transport);
  await b.sync(drive.transport);

  const keep = va.id < vb.id ? va.id : vb.id;
  for (const d of [a, b]) {
    const vehicles = await d.repo.getAllVehicles();
    assert.equal(vehicles.length, 1);
    assert.equal(vehicles[0].id, keep);
    assert.deepEqual(vehicles[0].fuel_entries.map((f) => f.id), [fb.id, fa.id]);
    assert.equal(vehicles[0].current_mileage, 90600);
  }
  assert.deepEqual(await liveState(a.db), await liveState(b.db));

  await a.repo.deleteVehicle(keep);
  await a.sync(drive.transport);
  await b.sync(drive.transport);
  assert.equal((await b.db.all("SELECT 1 FROM fuel_entries WHERE deleted_at IS NULL")).length, 0);
});

test("after a reset, the first push carries rows other devices wrote, so a new account gets everything", async () => {
  const first = memoryDrive();
  const a = await device();
  const b = await device();
  const v = await b.repo.createVehicle({ make: "Skoda", model: "Fabia" });
  await b.repo.createMaintenanceLog(v.id, { date: "2025-07-01", mileage: 9000, cost_cents: 5000 });
  await b.sync(first.transport);
  await a.sync(first.transport); // a now holds rows written by b

  // a signs in to another account: b's files aren't there.
  const second = memoryDrive();
  await a.resetSync();
  await a.sync(second.transport);
  const c = await device();
  await c.sync(second.transport);
  assert.equal((await c.repo.getVehicleById(v.id))?.maintenance_logs.length, 1);
  assert.deepEqual(await liveState(c.db), await liveState(a.db));
});

test("a change file deleted from Drive doesn't stall sync silently: others wait and say so, the writer heals it", async () => {
  const drive = memoryDrive();
  const a = await device();
  const b = await device();
  const v1 = await a.repo.createVehicle({ make: "Seat", model: "Ibiza" });
  await a.sync(drive.transport);
  const v2 = await a.repo.createVehicle({ make: "Seat", model: "Leon" });
  await a.sync(drive.transport);
  const v3 = await a.repo.createVehicle({ make: "Seat", model: "Arona" });
  await a.sync(drive.transport);

  // Someone deletes a's second change file by hand.
  const second = (await drive.transport.list()).find((f) => f.name === syncFileName({ kind: "changes", deviceId: a.deviceId, seq: 2 }))!;
  await drive.transport.remove(second);

  const stuck = await b.sync(drive.transport);
  assert.deepEqual(stuck.waiting, [{ deviceId: a.deviceId, missing: 2 }]);
  assert.deepEqual((await b.repo.getAllVehicles()).map((v) => v.id), [v1.id], "files after the hole wait");
  assert.deepEqual(await getSyncProblem(b.repo), { kind: "waiting", text: SYNC_WAITING_TEXT });

  // a syncs with nothing new, notices the hole in its own files and writes a snapshot.
  const healing = await a.sync(drive.transport);
  assert.equal(healing.compacted, true);

  const healed = await b.sync(drive.transport);
  assert.deepEqual(healed.waiting, []);
  assert.deepEqual((await b.repo.getAllVehicles()).map((v) => v.id).sort(), [v1.id, v2.id, v3.id].sort());
  assert.equal(await getSyncProblem(b.repo), null);
  assert.equal((await a.sync(drive.transport)).compacted, false, "no hole left, so no more snapshots");
});
