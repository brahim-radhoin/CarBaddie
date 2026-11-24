import { useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getGoogleDriveStatus, syncNow } from "../services/googleDrive";
import { haptic } from "../haptics";

/** How long the pull spinner stays: long enough to say "got it", then the Syncing indicator takes over. */
const ACK_MS = 600;

/**
 * Pull to refresh = sync. Signed in, it runs the same sync as the automatic one (so the "Syncing"
 * indicator shows and screens refresh when something arrived); signed out, it just reloads what is on
 * the phone. Never shows an error: a failed pull leaves things as they were.
 *
 * The platform spinner only acknowledges the pull and then leaves, while the sync goes on: a sync can
 * take a minute on a slow connection, and the spinner sits over the top of the screen, swallowing taps
 * (on the garage, the "other vehicles" row). The "Syncing" indicator beside the app name shows the rest.
 */
export function usePullToSync() {
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    haptic.selection();
    const work = (async () => {
      try {
        const status = await getGoogleDriveStatus();
        if (status.isConnected) await syncNow();
        await queryClient.invalidateQueries();
      } catch (e) {
        console.warn("Pull to sync failed:", e);
      }
    })();
    await Promise.race([work, new Promise((resolve) => setTimeout(resolve, ACK_MS))]);
    setRefreshing(false);
  }, [queryClient]);
  return { refreshing, onRefresh };
}
