// A row of chips that narrows a list (the Overview filters). Lighter than SegmentedTabs on purpose: the
// tabs above choose what you look at, these only refine it. The chosen chip is marked with the accent
// (selection), the others are outlined. Each chip is a 48dp touch target around a smaller pill.
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Text } from "@/components/Themed";
import { Tap } from "@/components/Tap";
import { TEXT, useTheme } from "@/src/theme";
import { haptic } from "@/src/haptics";

export function FilterChips<K extends string>({
  options,
  value,
  onChange,
  label,
  style,
}: {
  options: readonly (readonly [K, string])[];
  value: K;
  onChange: (key: K) => void;
  /** What the chips choose, for screen readers ("Show"). */
  label: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  return (
    <ScrollView
      horizontal
      overScrollMode="never"
      showsHorizontalScrollIndicator={false}
      style={style}
      contentContainerStyle={styles.row}
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
    >
      {options.map(([key, text]) => {
        const chosen = key === value;
        return (
          <Tap
            key={key}
            accessibilityRole="radio"
            accessibilityState={{ checked: chosen }}
            onPress={() => {
              if (chosen) return;
              haptic.selection();
              onChange(key);
            }}
            style={styles.target}
          >
            <View
              style={[
                styles.chip,
                chosen
                  ? { backgroundColor: colors.raised, borderColor: colors.accent }
                  : { backgroundColor: "transparent", borderColor: colors.border },
              ]}
            >
              <Text style={[styles.text, { color: chosen ? colors.text : colors.textSecondary }]}>{text}</Text>
            </View>
          </Tap>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: 8, alignItems: "center" },
  target: { minHeight: 48, justifyContent: "center" },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  text: { ...TEXT.caption, fontWeight: "500" },
});
