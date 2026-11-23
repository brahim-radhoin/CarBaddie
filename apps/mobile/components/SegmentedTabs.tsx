// Tabs (or a picker) with a pill that moves to the chosen one: its leading edge springs out first and
// the trailing edge follows, so it stretches a little in the direction it travels and settles, then
// labels cross-fade between their
// resting and chosen colours as the pill passes, so no label is ever the wrong colour for what is
// under it. A selection tick on change. Under reduce motion the pill moves without animating.
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, type SharedValue } from "react-native-reanimated";
import { Text } from "@/components/Themed";
import { useTheme } from "@/src/theme";
import { haptic } from "@/src/haptics";

const PAD = 3;
/** The edge it moves towards leads; the other follows a beat later. */
const EDGE_FAST = { damping: 22, stiffness: 520, mass: 0.6 } as const;
const EDGE_SLOW = { damping: 24, stiffness: 320, mass: 0.7 } as const;

export function SegmentedTabs<K extends string>({
  options,
  value,
  onChange,
  style,
  role = "tablist",
  label,
}: {
  options: readonly (readonly [K, string])[];
  value: K;
  onChange: (key: K) => void;
  style?: StyleProp<ViewStyle>;
  /** "radiogroup" for a picker (a setting), "tablist" for tabs. */
  role?: "tablist" | "radiogroup";
  label?: string;
}) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const index = Math.max(0, options.findIndex(([k]) => k === value));
  const lead = useSharedValue(index); // the pill's two edges, in item units
  const trail = useSharedValue(index);
  const [width, setWidth] = useState(0);
  const itemWidth = width > 0 ? (width - PAD * 2) / options.length : 0;

  useEffect(() => {
    if (reduce) {
      lead.value = trail.value = index;
      return;
    }
    lead.value = withSpring(index, EDGE_FAST);
    trail.value = withSpring(index, EDGE_SLOW);
  }, [index, reduce, lead, trail]);

  const pill = useAnimatedStyle(() => {
    const left = Math.min(lead.value, trail.value);
    const right = Math.max(lead.value, trail.value);
    return { width: (right - left + 1) * itemWidth, transform: [{ translateX: left * itemWidth }] };
  }, [itemWidth]);

  return (
    <View
      accessibilityRole={role}
      accessibilityLabel={label}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.bar, { backgroundColor: colors.card, borderColor: colors.border }, style]}
    >
      {itemWidth > 0 && <Animated.View pointerEvents="none" style={[styles.pill, { backgroundColor: colors.primary }, pill]} />}
      {options.map(([key, label], i) => (
        <Pressable
          key={key}
          accessibilityRole={role === "tablist" ? "tab" : "radio"}
          accessibilityState={{ selected: i === index }}
          style={styles.item}
          onPress={() => {
            if (key !== value) {
              haptic.selection();
              onChange(key);
            }
          }}
        >
          <Label label={label} i={i} lead={lead} trail={trail} restColor={colors.text} chosenColor={colors.onPrimary} />
        </Pressable>
      ))}
    </View>
  );
}

/** Light where the pill covers it, dark elsewhere: how much of item i lies under the pill's span. */
function Label({ label, i, lead, trail, restColor, chosenColor }: { label: string; i: number; lead: SharedValue<number>; trail: SharedValue<number>; restColor: string; chosenColor: string }) {
  const chosen = useAnimatedStyle(() => {
    const left = Math.min(lead.value, trail.value);
    const right = Math.max(lead.value, trail.value) + 1;
    return { opacity: Math.max(0, Math.min(1, Math.min(right, i + 1) - Math.max(left, i))) };
  });
  const rest = useAnimatedStyle(() => {
    const left = Math.min(lead.value, trail.value);
    const right = Math.max(lead.value, trail.value) + 1;
    return { opacity: 1 - Math.max(0, Math.min(1, Math.min(right, i + 1) - Math.max(left, i))) };
  });
  return (
    <View>
      <Animated.View style={rest}>
        <Text style={[styles.text, { color: restColor }]} numberOfLines={1}>{label}</Text>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, chosen]}>
        <Text style={[styles.text, { color: chosenColor }]} numberOfLines={1}>{label}</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", borderRadius: 10, borderWidth: 1, padding: PAD },
  pill: { position: "absolute", top: PAD, bottom: PAD, left: PAD, borderRadius: 8 },
  item: { flex: 1, minHeight: 44, justifyContent: "center", alignItems: "center", paddingVertical: 8 },
  text: { fontSize: 12, fontWeight: "600", textAlign: "center" },
});
