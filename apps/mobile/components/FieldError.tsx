// A wrong entry: the field shakes side to side once (about 300 ms, like a head shake), a warning tick,
// and the reason sits under the field instead of in a pop-up. Forms keep their errors in
// `useFieldErrors`; core ValidationErrors map onto the same field names. Nothing moves under reduce motion.
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from "react";
import { Dimensions, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent, type StyleProp, type ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import { ValidationError } from "@carbaddie/core";
import { Text } from "@/components/Themed";
import { useTheme, TEXT } from "@/src/theme";
import { haptic } from "@/src/haptics";

export type FieldErrors = Record<string, string>;

type Scrollable = { scrollTo(options: { y: number; animated?: boolean }): void };

/**
 * The form's errors. Give it the form's scroll view (and spread `scrollProps` on it) and a failed save
 * also scrolls the first wrong field into view, since the save button is usually below them.
 */
export function useFieldErrors(scroll?: RefObject<Scrollable | null>) {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [attempt, setAttempt] = useState(0);
  // The fields this form shows an error slot for (each FieldError registers itself).
  const shown = useRef(new Set<string>());
  const offset = useRef(0);
  const revealPending = useRef(false);
  const scrollProps = {
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      offset.current = e.nativeEvent.contentOffset.y;
    },
    scrollEventThrottle: 16,
  };
  /** The first wrong field (the first to ask after a failed save) gets scrolled to. */
  const claimReveal = useCallback(() => {
    if (!revealPending.current) return false;
    revealPending.current = false;
    return true;
  }, []);
  const reveal = useCallback(
    (windowY: number) => {
      const { height } = Dimensions.get("window");
      if (windowY > 100 && windowY < height - 160) return; // already in view
      scroll?.current?.scrollTo({ y: Math.max(0, offset.current + windowY - 140), animated: true });
    },
    [scroll],
  );
  /** Show these errors: the fields shake and a warning tick plays. */
  const fail = useCallback((next: FieldErrors) => {
    setErrors(next);
    revealPending.current = true;
    setAttempt((n) => n + 1);
    haptic.warning();
  }, []);
  /**
   * A save that failed: a core ValidationError becomes errors under its fields (true). Anything else,
   * or an error for a field this form has no slot for, is left to the caller (false), so nothing is lost.
   */
  const fromError = useCallback(
    (err: unknown, rename: Record<string, string> = {}): boolean => {
      if (!(err instanceof ValidationError)) return false;
      if (Object.keys(err.fieldErrors).some((f) => !shown.current.has(rename[f] ?? f))) return false;
      const next: FieldErrors = {};
      for (const [field, messages] of Object.entries(err.fieldErrors)) {
        const key = rename[field] ?? field;
        next[key] = next[key] ? `${next[key]} ${messages.join(" ")}` : messages.join(" ");
      }
      fail(next);
      return true;
    },
    [fail],
  );
  /** Typing in a field takes its error away. */
  const clear = useCallback((field: string) => setErrors((prev) => {
    if (!(field in prev)) return prev;
    const { [field]: _gone, ...rest } = prev;
    return rest;
  }), []);
  return { errors, attempt, fail, fromError, clear, shown, scrollProps, claimReveal, reveal };
}

export type FieldErrorState = ReturnType<typeof useFieldErrors>;

export function FieldError({ form, field, children, style }: { form: FieldErrorState; field: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const x = useSharedValue(0);
  const box = useRef<ComponentRef<typeof View>>(null);
  const message = form.errors[field];
  useEffect(() => {
    const set = form.shown.current;
    set.add(field);
    return () => void set.delete(field);
  }, [form.shown, field]);

  useEffect(() => {
    if (!message || form.attempt === 0) return;
    if (form.claimReveal()) box.current?.measureInWindow((_x: number, y: number) => form.reveal(y));
    if (reduce) return;
    const step = (to: number) => withTiming(to, { duration: 50, easing: Easing.out(Easing.quad) });
    x.value = withSequence(step(-8), step(8), step(-6), step(6), step(-3), withTiming(0, { duration: 50 }));
    // Each failed save shakes the fields still wrong, so `attempt` is the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.attempt]);

  const shake = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View ref={box} style={style}>
      <Animated.View style={shake}>{children}</Animated.View>
      {message ? (
        <Text style={[styles.text, { color: colors.danger }]} accessibilityLiveRegion="polite" accessibilityRole="alert">
          {message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  text: { ...TEXT.caption, marginTop: 4 },
});
