// Placeholders while a screen's data loads: shapes where the content will be, gently breathing so
// it reads as "on its way" rather than empty. Still under reduce motion.
import { useEffect } from "react";
import { StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { useTheme } from "@/src/theme";

export function Skeleton({ width = "100%", height = 16, radius = 8, style }: { width?: DimensionValue; height?: number; radius?: number; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const pulse = useSharedValue(0);
  useEffect(() => {
    if (!reduce) pulse.value = withRepeat(withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [reduce, pulse]);
  const breathe = useAnimatedStyle(() => ({ opacity: 0.55 + 0.45 * pulse.value }));
  return <Animated.View style={[{ width, height, borderRadius: radius, backgroundColor: colors.raised }, breathe, style]} />;
}

/** A screen of a vehicle's details on its way: a header card and a few rows. */
export function ScreenSkeleton() {
  const { colors } = useTheme();
  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]} accessibilityLabel="Loading" accessibilityRole="progressbar">
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Skeleton width="40%" height={14} />
        <Skeleton width="65%" height={24} style={{ marginTop: 8 }} />
        <View style={styles.row}>
          <Skeleton width="28%" height={36} />
          <Skeleton width="28%" height={36} />
          <Skeleton width="28%" height={36} />
        </View>
      </View>
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} height={64} radius={12} style={{ marginTop: 12 }} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16 },
  card: { borderRadius: 16, borderWidth: 1, padding: 18 },
  row: { flexDirection: "row", justifyContent: "space-between", marginTop: 18 },
});
