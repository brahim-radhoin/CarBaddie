// The favourite star: filled in the accent when the vehicle is on the deck, an outline when not.
// Starring pops it (a quick grow and spring back) and six dots burst out from it; unstarring just empties it. The change shows at
// once (useSetFavorite updates the list before the write). 48dp target, spoken as a switch.
import { useEffect, useRef } from "react";
import { View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming, type SharedValue } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { Tap } from "@/components/Tap";
import { TOUCH, useTheme } from "@/src/theme";
import { useSetFavorite } from "@/src/hooks/useDatabase";

const DOTS = [0, 1, 2, 3, 4, 5].map((i) => (i * Math.PI) / 3 - Math.PI / 2);

/** One dot of the burst: flies out from the star's centre and fades. */
function BurstDot({ angle, burst, distance, color }: { angle: number; burst: SharedValue<number>; distance: number; color: string }) {
  const style = useAnimatedStyle(() => ({
    opacity: burst.value === 0 ? 0 : 1 - burst.value,
    transform: [
      { translateX: Math.cos(angle) * distance * burst.value },
      { translateY: Math.sin(angle) * distance * burst.value },
      { scale: 1 - 0.5 * burst.value },
    ],
  }));
  return <Animated.View pointerEvents="none" style={[{ position: "absolute", width: 4, height: 4, borderRadius: 2, backgroundColor: color }, style]} />;
}

const STAR = "M12 2.6l2.9 5.9 6.5.95-4.7 4.6 1.1 6.45L12 17.45 6.2 20.5l1.1-6.45-4.7-4.6 6.5-.95z";

export function StarButton({ vehicle, size = 22 }: { vehicle: { id: string; make: string; model: string; is_favorite?: boolean | null }; size?: number }) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const setFavorite = useSetFavorite();
  const on = vehicle.is_favorite === true;
  const pop = useSharedValue(1);
  const burst = useSharedValue(0);
  const wasOn = useRef(on);

  useEffect(() => {
    if (on && !wasOn.current && !reduce) {
      pop.value = withSequence(withTiming(1.3, { duration: 110 }), withSpring(1, { damping: 9, stiffness: 260 }));
      burst.value = 0;
      burst.value = withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) }, (done) => {
        if (done) burst.value = 0;
      });
    }
    wasOn.current = on;
  }, [on, reduce, pop, burst]);

  const style = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  const name = `${vehicle.make} ${vehicle.model}`;
  return (
    <Tap
      accessibilityRole="switch"
      accessibilityLabel={`Favourite, ${name}`}
      accessibilityState={{ checked: on }}
      accessibilityHint={on ? "Takes it off the garage deck" : "Puts it on the garage deck"}
      hitSlop={4}
      scale={0.85}
      onPress={() => setFavorite.mutate({ id: vehicle.id, favorite: !on })}
      style={{ minWidth: TOUCH, minHeight: TOUCH, alignItems: "center", justifyContent: "center" }}
    >
      <View pointerEvents="none" style={{ position: "absolute", alignItems: "center", justifyContent: "center" }}>
        {DOTS.map((angle) => (
          <BurstDot key={angle} angle={angle} burst={burst} distance={size * 0.9} color={colors.accent} />
        ))}
      </View>
      <Animated.View style={style}>
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path
            d={STAR}
            fill={on ? colors.accent : "none"}
            stroke={on ? colors.accent : colors.textMuted}
            strokeWidth={1.8}
            strokeLinejoin="round"
          />
        </Svg>
      </Animated.View>
    </Tap>
  );
}
