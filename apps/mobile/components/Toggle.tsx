// The on/off switch, replacing the platform one so it moves like the rest of the app: the thumb
// springs across with a little life, the track colour follows it, and while a finger is down the
// thumb stretches towards where it will go (as iOS switches do). A selection tick on change.
// Under reduce motion it changes at once. Same props as React Native's Switch for what we used.
import { useEffect } from "react";
import { Pressable, StyleSheet } from "react-native";
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useTheme } from "@/src/theme";
import { haptic } from "@/src/haptics";

const W = 52;
const H = 32;
const PAD = 3;
const THUMB = H - PAD * 2;
const STRETCH = 6;
const SPRING = { damping: 15, stiffness: 260, mass: 0.7 } as const;

export function Toggle({
  value,
  onValueChange,
  disabled,
  accessibilityLabel,
}: {
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const on = useSharedValue(value ? 1 : 0);
  const held = useSharedValue(0);

  useEffect(() => {
    on.value = reduce ? (value ? 1 : 0) : withSpring(value ? 1 : 0, SPRING);
  }, [value, reduce, on]);

  const offColour = colors.border;
  const onColour = colors.accent;
  const track = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(on.value, [0, 1], [offColour, onColour]),
  }));
  const thumb = useAnimatedStyle(() => {
    const width = THUMB + STRETCH * held.value;
    // Stretch towards the side it will move to: grow right when off, left when on.
    const x = on.value * (W - PAD * 2 - THUMB) - (on.value > 0.5 ? STRETCH * held.value : 0);
    return { width, transform: [{ translateX: x }] };
  });

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      disabled={disabled}
      hitSlop={8}
      onPressIn={() => {
        if (!reduce) held.value = withTiming(1, { duration: 120 });
      }}
      onPressOut={() => {
        held.value = reduce ? 0 : withSpring(0, SPRING);
      }}
      onPress={() => {
        haptic.selection();
        onValueChange(!value);
      }}
      style={[styles.hit, disabled && { opacity: 0.4 }]}
    >
      <Animated.View style={[styles.track, track]}>
        <Animated.View style={[styles.thumb, thumb]} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hit: { minHeight: 48, justifyContent: "center" },
  track: { width: W, height: H, borderRadius: H / 2, padding: PAD, justifyContent: "center" },
  thumb: {
    height: THUMB,
    borderRadius: THUMB / 2,
    backgroundColor: "#ffffff",
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
});
