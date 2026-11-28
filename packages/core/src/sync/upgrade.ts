// Brings rows from a device on an older schema up to this one before they are merged.
// (Files from a newer schema are refused instead: see engine.ts.)

import type { SyncRow } from "./files";

/** Returns the row as this schema expects it. `fromVersion` is the schema of the file it came in. */
export function upgradeRow(table: string, row: SyncRow, fromVersion: number): SyncRow {
  let r = row;
  if (fromVersion < 5 && table === "maintenance_logs" && !("cost_cents" in r) && !("cost_milli" in r)) {
    // v5: `cost` (a decimal) became `cost_cents`.
    const { cost, ...rest } = r;
    r = { ...rest, cost_cents: Math.round(Number(cost ?? 0) * 100) };
  }
  if (fromVersion < 12 && (table === "maintenance_logs" || table === "fuel_entries") && "cost_cents" in r && !("cost_milli" in r)) {
    // v12: hundredths (`cost_cents`) became thousandths (`cost_milli`), for three-decimal currencies.
    const { cost_cents, ...rest } = r;
    r = { ...rest, cost_milli: Math.round(Number(cost_cents ?? 0) * 10) };
  }
  return r;
}
