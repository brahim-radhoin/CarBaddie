// A pressable that feels physical: it shrinks the moment a finger lands and springs back when it
// lifts, on the UI thread, picking up mid-way if pressed again. Under reduce motion it dims instead.
// Takes TouchableOpacity's props (activeOpacity is accepted and ignored), so it replaces it 1:1.
import type { ReactNode } from "react";
import { Pressable, StyleSheet, type GestureResponderEvent, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { PRESS_IN, PRESS_OUT, PRESS_SCALE } from "@/src/motion";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * Press-in/out handlers and the animated style for any pressable. `restOpacity` is the element's own
 * opacity (e.g. 0.5 when disabled): the press dims relative to it instead of replacing it.
 */
export function usePressFeedback(scale = PRESS_SCALE, restOpacity = 1) {
  const reduce = useReducedMotion();
  const pressed = useSharedValue(0);
  const style = useAnimatedStyle(
    () =>
      reduce
        ? { opacity: restOpacity * (1 - 0.3 * pressed.value) }
        : { opacity: restOpacity * (1 - 0.08 * pressed.value), transform: [{ scale: 1 - (1 - scale) * pressed.value }] },
    [reduce, restOpacity, scale],
  );
  return {
    style,
    onPressIn: () => {
      pressed.value = withTiming(1, PRESS_IN);
    },
    onPressOut: () => {
      pressed.value = reduce ? withTiming(0, PRESS_IN) : withSpring(0, PRESS_OUT);
    },
  };
}

export type TapProps = Omit<PressableProps, "style" | "children"> & {
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  /** Accepted for TouchableOpacity compatibility; the press feedback is the same everywhere. */
  activeOpacity?: number;
  /** How far it shrinks when pressed (default 0.97; large cards look better at 0.98). */
  scale?: number;
};

/**
 * Feedback waits 50 ms, as iOS does in scroll views: a finger that starts a scroll on a row doesn't
 * make it flinch, and a deliberate tap still feels immediate.
 */
const PRESS_DELAY_MS = 50;

export function Tap({ style, children, activeOpacity: _activeOpacity, scale, onPressIn, onPressOut, unstable_pressDelay = PRESS_DELAY_MS, ...rest }: TapProps) {
  const restOpacity = StyleSheet.flatten(style)?.opacity;
  const feedback = usePressFeedback(scale, typeof restOpacity === "number" ? restOpacity : 1);
  return (
    <AnimatedPressable
      {...rest}
      unstable_pressDelay={unstable_pressDelay}
      onPressIn={(e: GestureResponderEvent) => {
        feedback.onPressIn();
        onPressIn?.(e);
      }}
      onPressOut={(e: GestureResponderEvent) => {
        feedback.onPressOut();
        onPressOut?.(e);
      }}
      style={[style, feedback.style]}
    >
      {children}
    </AnimatedPressable>
  );
}
