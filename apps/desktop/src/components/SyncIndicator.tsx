// "Syncing" next to the app name while a sync runs or data is being refreshed, as on the phone.
// What is on screen stays (the cached copy) until fresh data arrives. Shown after 300 ms so quick
// refreshes don't flicker; the ring is still under reduce motion.
import { useEffect, useState } from "react";
import { useIsFetching } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { SYNC_FAILED_EVENT, SYNC_STARTED_EVENT, SYNCED_EVENT } from "../services/sync";

function useSyncing(): boolean {
  const [syncing, setSyncing] = useState(false);
  useEffect(() => {
    const start = () => setSyncing(true);
    const stop = () => setSyncing(false);
    window.addEventListener(SYNC_STARTED_EVENT, start);
    window.addEventListener(SYNCED_EVENT, stop);
    window.addEventListener(SYNC_FAILED_EVENT, stop);
    return () => {
      window.removeEventListener(SYNC_STARTED_EVENT, start);
      window.removeEventListener(SYNCED_EVENT, stop);
      window.removeEventListener(SYNC_FAILED_EVENT, stop);
    };
  }, []);
  return syncing;
}

export function SyncIndicator() {
  const syncing = useSyncing();
  const fetching = useIsFetching() > 0;
  const busy = syncing || fetching;
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!busy) return setShown(false);
    const t = setTimeout(() => setShown(true), 300);
    return () => clearTimeout(t);
  }, [busy]);
  return (
    <AnimatePresence>
      {shown && (
        <motion.span
          role="status"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="flex items-center gap-1.5 text-xs text-muted-foreground"
        >
          <span className="h-3 w-3 rounded-full border-2 border-border border-t-brand-accent animate-spin" aria-hidden="true" />
          Syncing
        </motion.span>
      )}
    </AnimatePresence>
  );
}
