// What the user should know about sync after the last run, in the same words on both apps.
// The engine records the outcome in app_settings (engine.ts `recordOutcome`); the apps show this.

import { SYNC_SETTING_KEYS } from "./engine.ts";

export interface SyncProblem {
  /**
   * "failed": the last sync stopped with an error (shown in the danger colour).
   * "blocked": a device runs a newer app whose files this one can't read (shown in the warn colour).
   * "waiting": a device's changes have a hole on Drive until it syncs again (shown in the warn colour).
   */
  kind: "failed" | "blocked" | "waiting";
  text: string;
}

export const SYNC_BLOCKED_TEXT = "Update CarBaddie to get changes from a device on a newer version";
export const SYNC_WAITING_TEXT = "Some changes from another device are missing on Drive; they arrive once that device syncs again";

/** Null when the last sync went through and every device's files could be read. */
export async function getSyncProblem(settings: { getSetting(key: string): Promise<string | null> }): Promise<SyncProblem | null> {
  const error = await settings.getSetting(SYNC_SETTING_KEYS.lastError);
  if (error) return { kind: "failed", text: `Last sync failed: ${error}` };
  const listed = async (key: string) => {
    try {
      const value: unknown = JSON.parse((await settings.getSetting(key)) ?? "null");
      return Array.isArray(value) && value.length > 0;
    } catch {
      return false; // unreadable: treat as empty; the next sync rewrites it
    }
  };
  if (await listed(SYNC_SETTING_KEYS.blocked)) return { kind: "blocked", text: SYNC_BLOCKED_TEXT };
  if (await listed(SYNC_SETTING_KEYS.waiting)) return { kind: "waiting", text: SYNC_WAITING_TEXT };
  return null;
}
