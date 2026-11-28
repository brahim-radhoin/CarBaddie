// Versioned schema migrations for the local SQLite database, tracked in `PRAGMA user_version`.
//
// Rules: never edit a migration that has shipped; add a new one. Each migration runs in its
// own transaction with foreign keys off (needed to rebuild tables). Migrations that rewrite
// data must leave `PRAGMA foreign_key_check` clean, otherwise they are rolled back.

import { intervalOverrideId, serviceEventId } from "../ids/uuid.ts";
import { builtinServiceTypeId, findBuiltinServiceTypeByName } from "../service-types/builtin.ts";
import { SEED_STAMP } from "./seed.ts";
import type { SqlDriver, WriteContext } from "./driver";

interface Migration {
  version: number;
  /**
   * How an older app sees what this migration changes, for sync (sync/engine.ts):
   * - "additive": only adds things an older app can ignore (a nullable column, a new table).
   *   Older apps keep syncing; they carry the columns they don't know through unchanged.
   * - "breaking": renames, removes or re-means something. Apps older than this version must
   *   stop reading files written after it (they are told to update).
   * Required on every migration, so adding one forces the author to decide. When unsure, "breaking".
   */
  compat: "additive" | "breaking";
  description: string;
  /**
   * Fail the migration if foreign keys are violated afterwards. Off for v1: databases from
   * before foreign keys were enforced can already hold orphans, which v2 removes.
   */
  checkForeignKeys: boolean;
  up(db: SqlDriver, ctx: WriteContext): Promise<void>;
}

/**
 * v1: the schema the mobile app created with CREATE TABLE IF NOT EXISTS before migrations
 * existed (integer ids). Existing installs already have it and are at user_version 0, so
 * this is a no-op for them; fresh installs get it and go straight on to v2.
 */
const V1_LEGACY_SCHEMA = `
  CREATE TABLE IF NOT EXISTS vehicles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    make TEXT NOT NULL,
    model TEXT NOT NULL,
    year INTEGER,
    vin TEXT UNIQUE,
    initial_mileage INTEGER,
    acquisition_date TEXT
  );
  CREATE TABLE IF NOT EXISTS service_types (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    recommended_interval_km INTEGER,
    recommended_interval_days INTEGER
  );
  CREATE TABLE IF NOT EXISTS custom_fields (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    service_type_id INTEGER NOT NULL REFERENCES service_types(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    field_type TEXT NOT NULL CHECK(field_type IN ('text','number','date','boolean')),
    unit TEXT,
    required INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    default_value TEXT,
    UNIQUE(service_type_id, name)
  );
  CREATE TABLE IF NOT EXISTS maintenance_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    service_type_id INTEGER REFERENCES service_types(id) ON DELETE SET NULL,
    date TEXT NOT NULL,
    mileage INTEGER NOT NULL,
    cost REAL NOT NULL DEFAULT 0,
    notes TEXT
  );
  CREATE TABLE IF NOT EXISTS custom_field_values (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    log_id INTEGER NOT NULL REFERENCES maintenance_logs(id) ON DELETE CASCADE,
    field_id INTEGER NOT NULL REFERENCES custom_fields(id) ON DELETE CASCADE,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS vehicle_service_interval_overrides (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    service_type_id INTEGER NOT NULL REFERENCES service_types(id) ON DELETE CASCADE,
    override_interval_km INTEGER,
    override_interval_days INTEGER,
    UNIQUE(vehicle_id, service_type_id)
  );
  CREATE TABLE IF NOT EXISTS service_type_resets (
    parent_id INTEGER NOT NULL REFERENCES service_types(id) ON DELETE CASCADE,
    reset_id INTEGER NOT NULL REFERENCES service_types(id) ON DELETE CASCADE,
    PRIMARY KEY (parent_id, reset_id)
  );
  CREATE TABLE IF NOT EXISTS service_type_suggestions (
    parent_id INTEGER NOT NULL REFERENCES service_types(id) ON DELETE CASCADE,
    suggestion_id INTEGER NOT NULL REFERENCES service_types(id) ON DELETE CASCADE,
    PRIMARY KEY (parent_id, suggestion_id)
  );
  CREATE INDEX IF NOT EXISTS idx_maintenance_logs_vehicle_id ON maintenance_logs(vehicle_id);
  CREATE INDEX IF NOT EXISTS idx_maintenance_logs_service_type_id ON maintenance_logs(service_type_id);
  CREATE INDEX IF NOT EXISTS idx_custom_fields_service_type_id ON custom_fields(service_type_id);
  CREATE INDEX IF NOT EXISTS idx_custom_field_values_log_id ON custom_field_values(log_id);
  CREATE INDEX IF NOT EXISTS idx_custom_field_values_field_id ON custom_field_values(field_id);
  CREATE INDEX IF NOT EXISTS idx_overrides_vehicle_id ON vehicle_service_interval_overrides(vehicle_id);
  CREATE INDEX IF NOT EXISTS idx_overrides_service_type_id ON vehicle_service_interval_overrides(service_type_id);
  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`;

/**
 * Sync columns on every synced table:
 * - updated_at: HLC timestamp of the last write (last writer wins on merge)
 * - deleted_at: HLC timestamp of deletion; rows are tombstoned, never removed, so the
 *   deletion can be synced
 * - device_id: the device that made the last write
 */
const SYNC_COLUMNS = `updated_at TEXT NOT NULL, deleted_at TEXT, device_id TEXT NOT NULL`;

const V2_TABLES = `
  CREATE TABLE vehicles_v2 (
    id TEXT PRIMARY KEY NOT NULL,
    make TEXT NOT NULL,
    model TEXT NOT NULL,
    year INTEGER,
    vin TEXT,
    initial_mileage INTEGER,
    acquisition_date TEXT,
    ${SYNC_COLUMNS}
  );
  CREATE TABLE service_types_v2 (
    id TEXT PRIMARY KEY NOT NULL,
    slug TEXT,
    name TEXT NOT NULL,
    recommended_interval_km INTEGER,
    recommended_interval_days INTEGER,
    ${SYNC_COLUMNS}
  );
  CREATE TABLE custom_fields_v2 (
    id TEXT PRIMARY KEY NOT NULL,
    service_type_id TEXT NOT NULL REFERENCES service_types(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    field_type TEXT NOT NULL CHECK(field_type IN ('text','number','date','boolean')),
    unit TEXT,
    required INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    default_value TEXT,
    archived_at TEXT,
    ${SYNC_COLUMNS}
  );
  CREATE TABLE maintenance_logs_v2 (
    id TEXT PRIMARY KEY NOT NULL,
    vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    service_type_id TEXT REFERENCES service_types(id) ON DELETE SET NULL,
    date TEXT NOT NULL,
    mileage INTEGER NOT NULL,
    cost REAL NOT NULL DEFAULT 0,
    notes TEXT,
    ${SYNC_COLUMNS}
  );
  CREATE TABLE custom_field_values_v2 (
    id TEXT PRIMARY KEY NOT NULL,
    log_id TEXT NOT NULL REFERENCES maintenance_logs(id) ON DELETE CASCADE,
    field_id TEXT NOT NULL REFERENCES custom_fields(id) ON DELETE CASCADE,
    value TEXT NOT NULL,
    ${SYNC_COLUMNS}
  );
  CREATE TABLE vehicle_service_interval_overrides_v2 (
    id TEXT PRIMARY KEY NOT NULL,
    vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    service_type_id TEXT NOT NULL REFERENCES service_types(id) ON DELETE CASCADE,
    override_interval_km INTEGER,
    override_interval_days INTEGER,
    ${SYNC_COLUMNS},
    UNIQUE(vehicle_id, service_type_id)
  );
  CREATE TABLE service_type_resets_v2 (
    parent_id TEXT NOT NULL REFERENCES service_types(id) ON DELETE CASCADE,
    reset_id TEXT NOT NULL REFERENCES service_types(id) ON DELETE CASCADE,
    ${SYNC_COLUMNS},
    PRIMARY KEY (parent_id, reset_id)
  );
  CREATE TABLE service_type_suggestions_v2 (
    parent_id TEXT NOT NULL REFERENCES service_types(id) ON DELETE CASCADE,
    suggestion_id TEXT NOT NULL REFERENCES service_types(id) ON DELETE CASCADE,
    ${SYNC_COLUMNS},
    PRIMARY KEY (parent_id, suggestion_id)
  );
`;

const V2_INDEXES = `
  CREATE UNIQUE INDEX ux_vehicles_vin ON vehicles(vin) WHERE vin IS NOT NULL AND deleted_at IS NULL;
  CREATE UNIQUE INDEX ux_service_types_name ON service_types(name) WHERE deleted_at IS NULL;
  CREATE UNIQUE INDEX ux_service_types_slug ON service_types(slug) WHERE slug IS NOT NULL;
  CREATE UNIQUE INDEX ux_custom_fields_active_name ON custom_fields(service_type_id, name)
    WHERE archived_at IS NULL AND deleted_at IS NULL;
  CREATE INDEX idx_maintenance_logs_vehicle_id ON maintenance_logs(vehicle_id);
  CREATE INDEX idx_maintenance_logs_service_type_id ON maintenance_logs(service_type_id);
  CREATE INDEX idx_custom_fields_service_type_id ON custom_fields(service_type_id);
  CREATE INDEX idx_custom_field_values_log_id ON custom_field_values(log_id);
  CREATE INDEX idx_custom_field_values_field_id ON custom_field_values(field_id);
  CREATE INDEX idx_overrides_vehicle_id ON vehicle_service_interval_overrides(vehicle_id);
  CREATE INDEX idx_overrides_service_type_id ON vehicle_service_interval_overrides(service_type_id);
`;

/** Tables rebuilt by v2, in an order where every table's references come before it. */
const V2_REBUILT_TABLES = [
  "vehicles",
  "service_types",
  "custom_fields",
  "maintenance_logs",
  "custom_field_values",
  "vehicle_service_interval_overrides",
  "service_type_resets",
  "service_type_suggestions",
] as const;

/**
 * v2: sync-ready data model. Integer ids become UUIDs (built-in service types and interval
 * overrides get deterministic ones), every synced table gets sync columns, custom fields can
 * be archived, and uniqueness only applies to live rows. Every row is carried over; rows that
 * already pointed at a missing parent (possible because foreign keys were not enforced before)
 * are dropped, or for a log's missing service type, set to NULL like ON DELETE SET NULL did.
 * Also accepts the desktop backend's copy of this schema (nullable date/mileage/cost, free-text
 * field_type) so the desktop can run it in roadmap step 4.
 */
async function migrateV2(db: SqlDriver, ctx: WriteContext): Promise<void> {
  const stamp = ctx.stamp();
  const device = ctx.deviceId;

  await db.exec(`
    DROP TABLE IF EXISTS temp.id_map;
    CREATE TEMP TABLE id_map (tbl TEXT NOT NULL, old INTEGER NOT NULL, new TEXT NOT NULL, slug TEXT,
                              PRIMARY KEY (tbl, old));
  `);
  const mapIds = async (tbl: string, ids: { id: number }[]) => {
    for (const { id } of ids) {
      await db.run("INSERT INTO id_map (tbl, old, new) VALUES (?, ?, ?)", [tbl, id, ctx.newId()]);
    }
  };

  // Old rows keep their order: UUIDv7 ids generated in sequence sort like the old integers.
  await mapIds("vehicles", await db.all<{ id: number }>("SELECT id FROM vehicles ORDER BY id"));

  // A service type named like a built-in becomes that built-in, so devices converge on one row.
  const usedSlugs = new Set<string>();
  for (const st of await db.all<{ id: number; name: string }>("SELECT id, name FROM service_types ORDER BY id")) {
    const builtin = findBuiltinServiceTypeByName(st.name);
    if (builtin && !usedSlugs.has(builtin.slug)) {
      usedSlugs.add(builtin.slug);
      await db.run("INSERT INTO id_map (tbl, old, new, slug) VALUES ('service_types', ?, ?, ?)", [
        st.id,
        builtinServiceTypeId(builtin.slug),
        builtin.slug,
      ]);
    } else {
      await db.run("INSERT INTO id_map (tbl, old, new) VALUES ('service_types', ?, ?)", [st.id, ctx.newId()]);
    }
  }

  await mapIds("custom_fields", await db.all<{ id: number }>("SELECT id FROM custom_fields ORDER BY id"));
  await mapIds("maintenance_logs", await db.all<{ id: number }>("SELECT id FROM maintenance_logs ORDER BY id"));
  await mapIds("custom_field_values", await db.all<{ id: number }>("SELECT id FROM custom_field_values ORDER BY id"));

  const overrides = await db.all<{ id: number; vehicle_id: string; service_type_id: string }>(`
    SELECT o.id, mv.new AS vehicle_id, ms.new AS service_type_id
    FROM vehicle_service_interval_overrides o
    JOIN id_map mv ON mv.tbl = 'vehicles' AND mv.old = o.vehicle_id
    JOIN id_map ms ON ms.tbl = 'service_types' AND ms.old = o.service_type_id
  `);
  for (const o of overrides) {
    await db.run("INSERT INTO id_map (tbl, old, new) VALUES ('vehicle_service_interval_overrides', ?, ?)", [
      o.id,
      intervalOverrideId(o.vehicle_id, o.service_type_id),
    ]);
  }

  await db.exec(V2_TABLES);
  const sync = [stamp, device];

  await db.run(
    `INSERT INTO vehicles_v2 (id, make, model, year, vin, initial_mileage, acquisition_date, updated_at, deleted_at, device_id)
     SELECT m.new, v.make, v.model, v.year, v.vin, v.initial_mileage, v.acquisition_date, ?, NULL, ?
     FROM vehicles v JOIN id_map m ON m.tbl = 'vehicles' AND m.old = v.id`,
    sync,
  );
  await db.run(
    `INSERT INTO service_types_v2 (id, slug, name, recommended_interval_km, recommended_interval_days, updated_at, deleted_at, device_id)
     SELECT m.new, m.slug, s.name, s.recommended_interval_km, s.recommended_interval_days, ?, NULL, ?
     FROM service_types s JOIN id_map m ON m.tbl = 'service_types' AND m.old = s.id`,
    sync,
  );
  await db.run(
    `INSERT INTO custom_fields_v2 (id, service_type_id, name, field_type, unit, required, sort_order, default_value,
                                   archived_at, updated_at, deleted_at, device_id)
     SELECT m.new, ms.new, f.name,
            CASE WHEN f.field_type IN ('text','number','date','boolean') THEN f.field_type ELSE 'text' END,
            f.unit, COALESCE(f.required, 0), COALESCE(f.sort_order, 0), f.default_value, NULL, ?, NULL, ?
     FROM custom_fields f
     JOIN id_map m ON m.tbl = 'custom_fields' AND m.old = f.id
     JOIN id_map ms ON ms.tbl = 'service_types' AND ms.old = f.service_type_id`,
    sync,
  );
  await db.run(
    `INSERT INTO maintenance_logs_v2 (id, vehicle_id, service_type_id, date, mileage, cost, notes, updated_at, deleted_at, device_id)
     SELECT m.new, mv.new, ms.new, COALESCE(l.date, date('now')), COALESCE(l.mileage, 0), COALESCE(l.cost, 0),
            l.notes, ?, NULL, ?
     FROM maintenance_logs l
     JOIN id_map m ON m.tbl = 'maintenance_logs' AND m.old = l.id
     JOIN id_map mv ON mv.tbl = 'vehicles' AND mv.old = l.vehicle_id
     LEFT JOIN id_map ms ON ms.tbl = 'service_types' AND ms.old = l.service_type_id`,
    sync,
  );
  await db.run(
    `INSERT INTO custom_field_values_v2 (id, log_id, field_id, value, updated_at, deleted_at, device_id)
     SELECT m.new, ml.new, mf.new, c.value, ?, NULL, ?
     FROM custom_field_values c
     JOIN id_map m ON m.tbl = 'custom_field_values' AND m.old = c.id
     JOIN id_map ml ON ml.tbl = 'maintenance_logs' AND ml.old = c.log_id
     JOIN maintenance_logs_v2 l2 ON l2.id = ml.new
     JOIN id_map mf ON mf.tbl = 'custom_fields' AND mf.old = c.field_id
     JOIN custom_fields_v2 f2 ON f2.id = mf.new`,
    sync,
  );
  await db.run(
    `INSERT INTO vehicle_service_interval_overrides_v2 (id, vehicle_id, service_type_id, override_interval_km,
                                                        override_interval_days, updated_at, deleted_at, device_id)
     SELECT m.new, mv.new, ms.new, o.override_interval_km, o.override_interval_days, ?, NULL, ?
     FROM vehicle_service_interval_overrides o
     JOIN id_map m ON m.tbl = 'vehicle_service_interval_overrides' AND m.old = o.id
     JOIN id_map mv ON mv.tbl = 'vehicles' AND mv.old = o.vehicle_id
     JOIN id_map ms ON ms.tbl = 'service_types' AND ms.old = o.service_type_id`,
    sync,
  );
  for (const [table, column] of [
    ["service_type_resets", "reset_id"],
    ["service_type_suggestions", "suggestion_id"],
  ] as const) {
    await db.run(
      `INSERT OR IGNORE INTO ${table}_v2 (parent_id, ${column}, updated_at, deleted_at, device_id)
       SELECT mp.new, mc.new, ?, NULL, ?
       FROM ${table} j
       JOIN id_map mp ON mp.tbl = 'service_types' AND mp.old = j.parent_id
       JOIN id_map mc ON mc.tbl = 'service_types' AND mc.old = j.${column}`,
      sync,
    );
  }

  for (const table of [...V2_REBUILT_TABLES].reverse()) {
    await db.exec(`DROP TABLE ${table}`);
  }
  for (const table of V2_REBUILT_TABLES) {
    await db.exec(`ALTER TABLE ${table}_v2 RENAME TO ${table}`);
  }
  await db.exec(V2_INDEXES);
  await db.exec("DROP TABLE temp.id_map");
}

/**
 * v7: garage visits. A visit (service_events) holds several maintenance logs (its items) through
 * maintenance_logs.event_id; a log without one is a visit of its own. Live logs of a vehicle that
 * share a date and odometer reading (the old "co-performed services") become one visit. Every
 * device runs this on its own copy, so the visits must come out identical everywhere: the id is
 * derived from vehicle, date and mileage, and SEED_STAMP lets any real edit win. The logs keep
 * their updated_at, so the grouping itself never needs to sync.
 */
async function migrateV7(db: SqlDriver, ctx: WriteContext): Promise<void> {
  await db.exec(`
    CREATE TABLE service_events (
      id TEXT PRIMARY KEY NOT NULL,
      vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      mileage INTEGER NOT NULL,
      shop TEXT,
      notes TEXT,
      ${SYNC_COLUMNS}
    );
    CREATE INDEX idx_service_events_vehicle_id ON service_events(vehicle_id);
    ALTER TABLE maintenance_logs ADD COLUMN event_id TEXT REFERENCES service_events(id);
    CREATE INDEX idx_maintenance_logs_event_id ON maintenance_logs(event_id);
  `);
  const groups = await db.all<{ vehicle_id: string; date: string; mileage: number }>(
    `SELECT l.vehicle_id, l.date, l.mileage FROM maintenance_logs l
     JOIN vehicles v ON v.id = l.vehicle_id AND v.deleted_at IS NULL
     WHERE l.deleted_at IS NULL
     GROUP BY l.vehicle_id, l.date, l.mileage HAVING COUNT(*) > 1`,
  );
  for (const g of groups) {
    const id = serviceEventId(g.vehicle_id, g.date, g.mileage);
    await db.run(
      `INSERT INTO service_events (id, vehicle_id, date, mileage, shop, notes, updated_at, deleted_at, device_id)
       VALUES (?, ?, ?, ?, NULL, NULL, ?, NULL, ?)`,
      [id, g.vehicle_id, g.date, g.mileage, SEED_STAMP, ctx.deviceId],
    );
    await db.run(
      "UPDATE maintenance_logs SET event_id = ? WHERE vehicle_id = ? AND date = ? AND mileage = ? AND deleted_at IS NULL",
      [id, g.vehicle_id, g.date, g.mileage],
    );
  }
}

export const MIGRATIONS: readonly Migration[] = [
  { version: 1, compat: "breaking", description: "legacy integer-id schema", checkForeignKeys: false, up: (db) => db.exec(V1_LEGACY_SCHEMA) },
  { version: 2, compat: "breaking", description: "UUID ids, sync columns, archivable custom fields", checkForeignKeys: true, up: migrateV2 },
  {
    // The vehicle catalog is a read-only app asset now, and Alembic no longer manages the
    // desktop database; both tables only exist in databases created by the Python backend.
    version: 3,
    compat: "breaking", // shipped before the rule existed: treated as breaking
    description: "drop backend-only tables",
    checkForeignKeys: false,
    up: (db) => db.exec("DROP TABLE IF EXISTS vehicle_definitions; DROP TABLE IF EXISTS alembic_version;"),
  },
  {
    // Sync merges two live vehicles with the same VIN into one: the duplicate is tombstoned
    // and points at the vehicle it was merged into, so logs that arrive for it later
    // (from a device that hadn't seen the merge yet) can be moved over too.
    version: 4,
    compat: "breaking", // shipped before the rule existed: treated as breaking
    description: "vehicles.merged_into for sync merges",
    checkForeignKeys: false,
    up: (db) => db.exec("ALTER TABLE vehicles ADD COLUMN merged_into TEXT"),
  },
  {
    // Money as exact integer hundredths, and settings both devices share (currency, units).
    // Sync converts `cost` in rows from devices still on v4 (sync/upgrade.ts).
    version: 5,
    compat: "breaking", // shipped before the rule existed: treated as breaking
    description: "maintenance_logs.cost_cents, synced preferences",
    checkForeignKeys: false,
    up: (db) =>
      db.exec(`
        ALTER TABLE maintenance_logs ADD COLUMN cost_cents INTEGER NOT NULL DEFAULT 0;
        UPDATE maintenance_logs SET cost_cents = CAST(ROUND(COALESCE(cost, 0) * 100) AS INTEGER);
        ALTER TABLE maintenance_logs DROP COLUMN cost;
        CREATE TABLE preferences (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL,
          ${SYNC_COLUMNS}
        );
      `),
  },
  {
    // Odometer readings recorded between services (mileage in km), so the current mileage
    // is known without a log. The vehicle's current mileage is the highest of these, its logs
    // and its initial mileage.
    version: 6,
    compat: "breaking", // shipped before the rule existed: treated as breaking
    description: "odometer_readings",
    checkForeignKeys: false,
    up: (db) =>
      db.exec(`
        CREATE TABLE odometer_readings (
          id TEXT PRIMARY KEY NOT NULL,
          vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
          date TEXT NOT NULL,
          mileage INTEGER NOT NULL,
          note TEXT,
          ${SYNC_COLUMNS}
        );
        CREATE INDEX idx_odometer_readings_vehicle_id ON odometer_readings(vehicle_id);
      `),
  },
  {
    version: 7,
    compat: "breaking", // shipped before the rule existed: treated as breaking
    description: "service_events: garage visits with several items",
    checkForeignKeys: true,
    up: migrateV7,
  },
  {
    // The garage deck: a body type picks the outline drawn for a vehicle, and a favourite
    // goes on the deck. Both stay NULL until the user sets them ("unset" resolves the same on
    // every device, see vehicles/garage.ts), so the migration writes no rows and the devices
    // cannot disagree. sync_extra holds columns a newer app sent that this one doesn't know,
    // so they travel on when this device re-sends the row (sync/extras.ts).
    version: 8,
    compat: "additive",
    description: "vehicles.body_type and is_favorite, sync_extra",
    checkForeignKeys: false,
    up: (db) =>
      db.exec(`
        ALTER TABLE vehicles ADD COLUMN body_type TEXT;
        ALTER TABLE vehicles ADD COLUMN is_favorite INTEGER;
        CREATE TABLE sync_extra (
          table_name TEXT NOT NULL,
          row_key TEXT NOT NULL,
          data TEXT NOT NULL,
          PRIMARY KEY (table_name, row_key)
        );
      `),
  },
  {
    // The part of the vehicle a service type sits in (maintenance/zones.ts): where it shows on the
    // outline and which group lists it under. NULL until the user picks one; a built-in then
    // resolves from its slug and a custom type to "other", the same on every device, so the
    // migration writes no rows.
    version: 9,
    compat: "additive",
    description: "service_types.zone",
    checkForeignKeys: false,
    up: (db) => db.exec("ALTER TABLE service_types ADD COLUMN zone TEXT"),
  },
  {
    // Fill-ups (fuel/consumption.ts): volume in millilitres and cost in hundredths, so sums are
    // exact; the odometer at the pump counts towards the current mileage. A new table: older apps
    // skip its rows in sync files and back-ups, and after an update a device reads every remote
    // file once more (db/open.ts), so rows it skipped while it was behind arrive then.
    version: 10,
    compat: "additive",
    description: "fuel_entries",
    checkForeignKeys: false,
    up: (db) =>
      db.exec(`
        CREATE TABLE fuel_entries (
          id TEXT PRIMARY KEY NOT NULL,
          vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
          date TEXT NOT NULL,
          mileage INTEGER NOT NULL,
          volume_ml INTEGER NOT NULL,
          cost_cents INTEGER NOT NULL DEFAULT 0,
          full_tank INTEGER NOT NULL DEFAULT 1,
          missed_previous INTEGER NOT NULL DEFAULT 0,
          station TEXT,
          notes TEXT,
          ${SYNC_COLUMNS}
        );
        CREATE INDEX idx_fuel_entries_vehicle_id ON fuel_entries(vehicle_id);
      `),
  },
  {
    // What a vehicle runs on (fuel/types.ts): picks the fuel price its fill-ups start from. NULL
    // until the user picks one, and NULL counts as unleaded on every device, so no rows are written.
    version: 11,
    compat: "additive",
    description: "vehicles.fuel_type",
    checkForeignKeys: false,
    up: (db) => db.exec("ALTER TABLE vehicles ADD COLUMN fuel_type TEXT"),
  },
  {
    // Money in thousandths of the currency (`cost_milli`), not hundredths, so three-decimal currencies
    // (TND, BHD, KWD, OMR...) keep their third decimal; every amount is the old one × 10, exactly. Breaking:
    // an older app would read the new amounts ten times too big, so it stops and is told to update. Sync
    // converts rows from older files (sync/upgrade.ts); backups keep `cost` decimals and `cost_cents` too.
    // With it, which kinds of vehicle a service type is for (vehicles/kinds.ts): NULL until the user picks,
    // resolved from the built-in's slug (or every kind) the same on every device, so no rows are written.
    version: 12,
    compat: "breaking",
    description: "cost_milli (thousandths) on maintenance_logs and fuel_entries, service_types.vehicle_kinds",
    checkForeignKeys: false,
    up: (db) =>
      db.exec(`
        ALTER TABLE maintenance_logs RENAME COLUMN cost_cents TO cost_milli;
        UPDATE maintenance_logs SET cost_milli = cost_milli * 10;
        ALTER TABLE fuel_entries RENAME COLUMN cost_cents TO cost_milli;
        UPDATE fuel_entries SET cost_milli = cost_milli * 10;
        ALTER TABLE service_types ADD COLUMN vehicle_kinds TEXT;
      `),
  },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

/**
 * The oldest app version that can still read what this one writes: the newest "breaking"
 * migration. Written into every sync file; a reader older than this stops at the file instead
 * of misreading it.
 */
export const MIN_READER_VERSION = Math.max(...MIGRATIONS.filter((m) => m.compat === "breaking").map((m) => m.version));

export async function getSchemaVersion(db: SqlDriver): Promise<number> {
  const [row] = await db.all<{ user_version: number }>("PRAGMA user_version");
  return Number(row?.user_version ?? 0);
}

/**
 * Brings the database to the latest schema. Safe to call on every start. Leaves foreign key
 * enforcement ON. Throws (after rolling back the failing migration) if a migration fails.
 */
export async function migrate(db: SqlDriver, ctx: WriteContext): Promise<{ from: number; to: number }> {
  const from = await getSchemaVersion(db);
  if (from > LATEST_SCHEMA_VERSION) {
    throw new Error(
      `Database schema v${from} is newer than this app supports (v${LATEST_SCHEMA_VERSION}). Update the app.`,
    );
  }

  // Must be set outside a transaction; rebuilding tables needs enforcement off.
  await db.exec("PRAGMA foreign_keys = OFF");
  try {
    for (const migration of MIGRATIONS) {
      if (migration.version <= from) continue;
      await db.exec("BEGIN IMMEDIATE");
      try {
        await migration.up(db, ctx);
        const violations = migration.checkForeignKeys ? await db.all("PRAGMA foreign_key_check") : [];
        if (violations.length > 0) {
          throw new Error(`Migration v${migration.version} left ${violations.length} foreign key violation(s)`);
        }
        await db.exec(`PRAGMA user_version = ${migration.version}`);
        await db.exec("COMMIT");
      } catch (error) {
        await db.exec("ROLLBACK");
        throw error;
      }
    }
  } finally {
    await db.exec("PRAGMA foreign_keys = ON");
  }
  return { from, to: LATEST_SCHEMA_VERSION };
}
