// "Syncing" next to the app name while a sync runs or data is being refreshed; what is on screen
// stays (it is the cached copy) until the fresh data arrives. Shown only after 300 ms so quick
// refreshes don't flicker. The ring turns; under reduce motion it is still.
import { useEffect, useState, useSyncExternalStore } from "react";
import { StyleSheet } from "react-native";
import Animated, { Easing, FadeIn, FadeOut, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { useIsFetching } from "@tanstack/react-query";
import { Text } from "@/components/Themed";
import { useTheme, TEXT } from "@/src/theme";
import { getSyncing, subscribeSyncing } from "@/src/services/googleDrive";

export function useBusy(): boolean {
  const syncing = useSyncExternalStore(subscribeSyncing, getSyncing, getSyncing);
  const fetching = useIsFetching() > 0;
  const busy = syncing || fetching;
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!busy) {
      setShown(false);
      return;
    }
    const t = setTimeout(() => setShown(true), 300);
    return () => clearTimeout(t);
  }, [busy]);
  return shown;
}

export function SyncIndicator() {
  const { colors } = useTheme();
  const busy = useBusy();
  const reduce = useReducedMotion();
  const turn = useSharedValue(0);

  useEffect(() => {
    if (busy && !reduce) {
      // From 0 every time: withRepeat goes back to where it started, so starting from where a cancelled
      // run stopped (say 0.8) would turn a fraction of a circle and snap back, over and over.
      turn.value = 0;
      turn.value = withRepeat(withTiming(1, { duration: 900, easing: Easing.linear }), -1);
    } else {
      cancelAnimation(turn);
    }
  }, [busy, reduce, turn]);

  const ring = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 360}deg` }] }));
  if (!busy) return null;
  return (
    <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(160)} style={styles.row} accessibilityLiveRegion="polite" accessibilityLabel="Syncing">
      <Animated.View style={[styles.ring, { borderColor: colors.border, borderTopColor: colors.accent }, ring]} />
      <Text style={[styles.text, { color: colors.textMuted }]}>Syncing</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  ring: { width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
  text: { ...TEXT.label },
});

