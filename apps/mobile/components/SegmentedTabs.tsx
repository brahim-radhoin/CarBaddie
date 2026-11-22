// Tabs with a pill that slides to the chosen one on a spring; labels cross-fade between their
// resting and chosen colours as the pill passes, so no label is ever the wrong colour for what is
// under it. A selection tick on change. Under reduce motion the pill moves without animating.
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, type SharedValue } from "react-native-reanimated";
import { Text } from "@/components/Themed";
import { useTheme } from "@/src/theme";
import { INDICATOR } from "@/src/motion";
import { haptic } from "@/src/haptics";

const PAD = 3;

export function SegmentedTabs<K extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: readonly (readonly [K, string])[];
  value: K;
  onChange: (key: K) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const index = Math.max(0, options.findIndex(([k]) => k === value));
  const position = useSharedValue(index);
  const [width, setWidth] = useState(0);
  const itemWidth = width > 0 ? (width - PAD * 2) / options.length : 0;

  useEffect(() => {
    position.value = reduce ? index : withSpring(index, INDICATOR);
  }, [index, reduce, position]);

  const pill = useAnimatedStyle(() => ({ width: itemWidth, transform: [{ translateX: position.value * itemWidth }] }), [itemWidth]);

  return (
    <View
      accessibilityRole="tablist"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.bar, { backgroundColor: colors.card, borderColor: colors.border }, style]}
    >
      {itemWidth > 0 && <Animated.View pointerEvents="none" style={[styles.pill, { backgroundColor: colors.primary }, pill]} />}
      {options.map(([key, label], i) => (
        <Pressable
          key={key}
          accessibilityRole="tab"
          accessibilityState={{ selected: i === index }}
          style={styles.item}
          onPress={() => {
            if (key !== value) {
              haptic.selection();
              onChange(key);
            }
          }}
        >
          <Label label={label} i={i} position={position} restColor={colors.text} chosenColor={colors.onPrimary} />
        </Pressable>
      ))}
    </View>
  );
}

function Label({ label, i, position, restColor, chosenColor }: { label: string; i: number; position: SharedValue<number>; restColor: string; chosenColor: string }) {
  const chosen = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - Math.abs(position.value - i)) }));
  const rest = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.abs(position.value - i)) }));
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
