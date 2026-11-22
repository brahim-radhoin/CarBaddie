// Haptics, used sparingly so each one means something:
// - selection: something settled into place (a deck card crossing the middle, a tab, an option, a row moved)
// - success:   a save went through
// - warning:   something was deleted
// The system's own haptics setting still applies. A build made before expo-haptics was added has no
// native module: then these do nothing (expo-haptics loads it as optional, so importing is safe).
import * as Haptics from "expo-haptics";
import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";

const enabled = (Platform.OS === "ios" || Platform.OS === "android") && requireOptionalNativeModule("ExpoHaptics") != null;

function quiet(run: () => Promise<void>) {
  if (!enabled) return;
  try {
    void run().catch(() => undefined);
  } catch {
    // never let feedback break the action it accompanies
  }
}

export const haptic = {
  selection: () => quiet(() => Haptics.selectionAsync()),
  success: () => quiet(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  warning: () => quiet(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
};
