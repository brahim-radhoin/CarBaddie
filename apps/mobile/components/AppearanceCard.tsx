import { Pressable, StyleSheet, Switch, View } from "react-native";
import { haptic } from "@/src/haptics";
import { ACCENTS, accentColor, type OutlineColour, type ThemeMode } from "@carbaddie/core";
import { Text } from "@/components/Themed";
import { Icon } from "@/components/Controls";
import { TOUCH, useTheme } from "@/src/theme";
import { setAccent, setLoopDeck, setMode, setOutline, useAppearance } from "@/src/appearance";

const MODES: { value: ThemeMode; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];

const OUTLINES: { value: OutlineColour; label: string }[] = [
  { value: "neutral", label: "Neutral" },
  { value: "accent", label: "Accent" },
];

/** A row of mutually exclusive choices on one track. */
function Segments<T extends string>({ label, options, value, onChange }: { label: string; options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.track, { backgroundColor: colors.raised, borderColor: colors.border }]}>
      {options.map((o) => {
        const selected = value === o.value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => {
              if (!selected) haptic.selection();
              onChange(o.value);
            }}
            style={[styles.segment, selected && { backgroundColor: colors.primary }]}
          >
            <Text style={[styles.segmentText, { color: selected ? colors.onPrimary : colors.text }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Mode, accent and outline colour (the same choices as the desktop Appearance settings), and the deck loop. */
export function AppearanceCard() {
  const { colors, dark } = useTheme();
  const { mode, accent, outline, loopDeck } = useAppearance();
  const scheme = dark ? "dark" : "light";
  const accentLabel = ACCENTS.find((a) => a.id === accent)?.label.toLowerCase();

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text style={[styles.label, { color: colors.text }]}>Mode</Text>
      <Text style={[styles.desc, { color: colors.textMuted }]}>Light, dark, or follow your phone</Text>
      <Segments label="Colour mode" options={MODES} value={mode} onChange={setMode} />

      <View style={[styles.divider, { borderTopColor: colors.border }]} />

      <Text style={[styles.label, { color: colors.text }]}>Accent</Text>
      <Text style={[styles.desc, { color: colors.textMuted }]}>
        Active tab, links and switches. Currently {accentLabel}
      </Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="Accent colour" style={styles.swatches}>
        {ACCENTS.map((a) => {
          const selected = a.id === accent;
          return (
            <Pressable
              key={a.id}
              accessibilityRole="radio"
              accessibilityLabel={a.label}
              accessibilityState={{ selected }}
              onPress={() => {
                if (!selected) haptic.selection();
                setAccent(a.id);
              }}
              style={[styles.swatchHit, selected && { borderColor: colors.text }]}
            >
              <View style={[styles.swatch, { backgroundColor: accentColor(a.id, scheme) }]}>
                {selected && <Icon name="check" color={colors.card} size={16} />}
              </View>
            </Pressable>
          );
        })}
      </View>

      <View style={[styles.divider, { borderTopColor: colors.border }]} />

      <Text style={[styles.label, { color: colors.text }]}>Vehicle outline</Text>
      <Text style={[styles.desc, { color: colors.textMuted }]}>Draw the garage outlines in the text colour or the accent</Text>
      <Segments label="Vehicle outline colour" options={OUTLINES} value={outline} onChange={setOutline} />

      <View style={[styles.divider, { borderTopColor: colors.border }]} />

      <View style={styles.switchRow}>
        <View style={styles.flex}>
          <Text style={[styles.label, { color: colors.text }]}>Loop the garage deck</Text>
          <Text style={[styles.desc, { color: colors.textMuted, marginBottom: 0 }]}>Swipe past the last card back to the first</Text>
        </View>
        <Switch
          value={loopDeck}
          onValueChange={(on) => {
            haptic.selection();
            setLoopDeck(on);
          }}
          trackColor={{ false: colors.textMuted, true: colors.accent }}
          thumbColor="#ffffff"
          accessibilityLabel="Loop the garage deck"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 14, borderWidth: 1, padding: 16 },
  label: { fontSize: 13, fontWeight: "600" },
  desc: { fontSize: 12, marginTop: 2, marginBottom: 12 },
  track: { flexDirection: "row", borderRadius: 12, borderWidth: 1, padding: 3 },
  segment: { flex: 1, minHeight: 44, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  segmentText: { fontSize: 14, fontWeight: "600" },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, marginVertical: 16 },
  swatches: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: TOUCH },
  flex: { flex: 1 },
  swatchHit: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, borderWidth: 2, borderColor: "transparent", alignItems: "center", justifyContent: "center" },
  swatch: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
});
