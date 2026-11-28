import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import { Text } from "@/components/Themed";
import { Tap } from "@/components/Tap";
import { TOUCH, useTheme, TEXT } from "@/src/theme";

type IconName = "close" | "check" | "add" | "warning" | "chevron" | "chevronLeft" | "chevronDown" | "calendar" | "search" | "up" | "down" | "arrange" | "chart" | "forward";

/**
 * Every icon is a plain SVG path (24 grid, 2 px round strokes). They repeat down lists (chevrons, ticks, the
 * arrange arrows, the deck's open arrow on every card) and a native symbol view each costs far more to draw on
 * Android than a path: it is what made the Service types tab stall while scrolling.
 */
const PATHS: Record<IconName, string> = {
  close: "M6 6l12 12M18 6L6 18",
  check: "M5 12.5l4.5 4.5L19 7.5",
  add: "M12 5v14M5 12h14",
  warning: "M12 4L2.5 20h19L12 4zM12 10v4.5M12 17.5v.01",
  chevron: "M9 6l6 6-6 6",
  chevronLeft: "M15 6l-6 6 6 6",
  chevronDown: "M6 9l6 6 6-6",
  calendar: "M5 6h14v14H5zM5 10.5h14M9 3.5v4M15 3.5v4",
  search: "M10.5 4.5a6 6 0 1 0 0 12 6 6 0 1 0 0-12zM15 15l5 5",
  up: "M12 19V5M6 11l6-6 6 6",
  down: "M12 5v14M6 13l6 6 6-6",
  arrange: "M8 19V5M4 9l4-4 4 4M16 5v14M12 15l4 4 4-4",
  chart: "M6 19v-7M12 19V5M18 19v-10",
  forward: "M5 12h14M13 6l6 6-6 6",
};

/** One icon set at one size, taking its colour from the text role it sits in. */
export function Icon({ name, color, size = 18 }: { name: IconName; color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d={PATHS[name]} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** Icon-only control: 48dp target, label required for screen readers. */
export function IconButton({
  name,
  label,
  onPress,
  color,
  disabled,
  style,
}: {
  name: IconName;
  label: string;
  onPress: () => void;
  color?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      scale={0.9}
      style={[styles.iconButton, disabled && { opacity: 0.3 }, style]}
    >
      <Icon name={name} color={color ?? colors.textSecondary} />
    </Tap>
  );
}

/** The app's button: shrinks under the finger and springs back (Tap). */
export function Button({
  label,
  onPress,
  variant = "primary",
  disabled,
  loading,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "outline" | "danger";
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const bg = variant === "primary" ? colors.primary : "transparent";
  const fg = variant === "primary" ? colors.onPrimary : variant === "danger" ? colors.danger : colors.text;
  const border = variant === "primary" ? colors.primary : colors.border;
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled || !!loading, busy: !!loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={[styles.button, { backgroundColor: bg, borderColor: border }, disabled && { opacity: 0.5 }, style]}
    >
      <Text style={[styles.buttonText, { color: fg }]}>{label}</Text>
    </Tap>
  );
}

/** Status dot (the signature): red overdue, amber due soon, nothing otherwise. */
/** `none` is a quiet grey dot: nothing to report (no record yet, no interval). */
export function StatusDot({ status }: { status: "overdue" | "soon" | "ok" | "none" }) {
  const { colors } = useTheme();
  const color = status === "overdue" ? colors.danger : status === "soon" ? colors.warn : status === "ok" ? colors.ok : colors.textMuted;
  return <View style={[styles.dot, { backgroundColor: color }]} />;
}

const styles = StyleSheet.create({
  iconButton: { minWidth: TOUCH, minHeight: TOUCH, alignItems: "center", justifyContent: "center", borderRadius: TOUCH / 2 },
  button: {
    minHeight: TOUCH,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: { ...TEXT.button },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
