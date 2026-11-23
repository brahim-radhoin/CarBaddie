import { Alert } from "react-native";
import { getRepository } from "./schema";

/**
 * "Load defaults": restores the built-in service types (see @carbaddie/core
 * service-types/builtin.ts), including ones the user deleted. Returns how many were added.
 */
export async function restoreDefaultServiceTypes(): Promise<number> {
  return (await getRepository()).restoreDefaultServiceTypes();
}

/**
 * Asks first: restoring brings back built-in service types that were deleted, on every synced
 * device. Calls `run` only on yes. One wording wherever the button is.
 */
export function confirmRestoreDefaults(run: () => void) {
  Alert.alert(
    "Restore default service types?",
    "Built-in service types you deleted come back, on all your synced devices. Your own service types and your changes stay as they are.",
    [
      { text: "Cancel", style: "cancel" },
      { text: "Restore", onPress: run },
    ],
  );
}

/** What a restore says when it is done. */
export function restoredMessage(count: number): string {
  return count > 0 ? `Restored ${count} service ${count === 1 ? "type" : "types"}` : "Every default service type is already there";
}
