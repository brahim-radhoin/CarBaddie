import { useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getGoogleDriveStatus, syncNow } from "../services/googleDrive";
import { haptic } from "../haptics";

/**
 * Pull to refresh = sync. Signed in, it runs the same sync as the automatic one (so the "Syncing"
 * indicator shows and screens refresh when something arrived); signed out, it just reloads what is on
 * the phone. Never shows an error: a failed pull leaves things as they were.
 */
export function usePullToSync() {
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    haptic.selection();
    try {
      const status = await getGoogleDriveStatus();
      if (status.isConnected) await syncNow();
      await queryClient.invalidateQueries();
    } catch (e) {
      console.warn("Pull to sync failed:", e);
    } finally {
      setRefreshing(false);
    }
  }, [queryClient]);
  return { refreshing, onRefresh };
}
