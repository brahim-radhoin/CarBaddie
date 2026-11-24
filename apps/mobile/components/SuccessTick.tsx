// "Draw the win": after a visit or fill-up is saved, a circle draws itself (280 ms), then the tick
// (190 ms), it holds a moment and fades. It sits above every screen (mounted once in app/_layout.tsx)
// because the form usually closes as the save lands. Under reduce motion it appears drawn and fades.
// The haptic is the mutation hook's (useDatabase.ts), not this.
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { useTheme } from "@/src/theme";

const AnimatedPath = Animated.createAnimatedComponent(Path);

const SIZE = 72;
const R = 30;
const RING = 2 * Math.PI * R;
// The ring as two half arcs starting at the top, clockwise (no rotate transform: on web it becomes an
// invalid transform-origin attribute).
const RING_PATH = `M${SIZE / 2} ${SIZE / 2 - R} A${R} ${R} 0 1 1 ${SIZE / 2} ${SIZE / 2 + R} A${R} ${R} 0 1 1 ${SIZE / 2} ${SIZE / 2 - R}`;
const TICK = 35; // length of the tick path below (11.3 + 23.3)
const OUT = Easing.out(Easing.cubic);

let show: (() => void) | null = null;
/** Play the tick (a no-op if the host isn't mounted). */
export function showSuccess() {
  show?.();
}

export function SuccessTickHost() {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const [visible, setVisible] = useState(false);
  const ring = useSharedValue(0);
  const tick = useSharedValue(0);
  const opacity = useSharedValue(0);
  const scale = useSharedValue(0.9);

  useEffect(() => {
    show = () => {
      setVisible(true);
      const hide = () => setVisible(false);
      if (reduce) {
        ring.value = 1;
        tick.value = 1;
        scale.value = 1;
        opacity.value = withSequence(withTiming(1, { duration: 0 }), withDelay(700, withTiming(0, { duration: 200 }, (done) => done && runOnJS(hide)())));
        return;
      }
      ring.value = 0;
      tick.value = 0;
      scale.value = 0.9;
      scale.value = withTiming(1, { duration: 280, easing: OUT });
      ring.value = withTiming(1, { duration: 280, easing: OUT });
      tick.value = withDelay(280, withTiming(1, { duration: 190, easing: OUT }));
      opacity.value = withSequence(
        withTiming(1, { duration: 120, easing: OUT }),
        withDelay(650, withTiming(0, { duration: 180, easing: Easing.in(Easing.cubic) }, (done) => done && runOnJS(hide)())),
      );
    };
    return () => {
      show = null;
    };
  }, [reduce, ring, tick, opacity, scale]);

  const ringProps = useAnimatedProps(() => ({ strokeDashoffset: RING * (1 - ring.value) }));
  const tickProps = useAnimatedProps(() => ({ strokeDashoffset: TICK * (1 - tick.value) }));
  const style = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ scale: scale.value }] }));

  if (!visible) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityLiveRegion="polite" accessibilityLabel="Saved">
      <Animated.View style={[styles.badge, { backgroundColor: colors.card, borderColor: colors.border }, style]}>
        <Svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
          <AnimatedPath
            d={RING_PATH}
            stroke={colors.ok}
            strokeWidth={3}
            fill="none"
            strokeDasharray={RING}
            strokeLinecap="round"
            animatedProps={ringProps}
          />
          <AnimatedPath
            d="M24 37 L32 45 L48 28"
            stroke={colors.ok}
            strokeWidth={3.5}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={TICK}
            animatedProps={tickProps}
          />
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: "absolute",
    top: "38%",
    alignSelf: "center",
    padding: 14,
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    elevation: 6,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
});
