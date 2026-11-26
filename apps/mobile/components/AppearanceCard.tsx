import { Pressable, StyleSheet, View } from "react-native";
import { Toggle } from "@/components/Toggle";
import { SegmentedTabs } from "@/components/SegmentedTabs";
import { haptic } from "@/src/haptics";
import { ACCENTS, DECK_FIGURES, MAX_DECK_FIGURES, accentColor, toggleDeckFigure, type OutlineColour, type ThemeMode } from "@carbaddie/core";
import { Tap } from "@/components/Tap";
import { Text } from "@/components/Themed";
import { Icon } from "@/components/Controls";
import { TOUCH, useTheme, TEXT } from "@/src/theme";
import { setAccent, setDeckFigures, setLoopDeck, setMode, setOutline, useAppearance } from "@/src/appearance";

const MODES: { value: ThemeMode; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];

const OUTLINES: { value: OutlineColour; label: string }[] = [
  { value: "neutral", label: "Neutral" },
  { value: "accent", label: "Accent" },
];

/** A row of mutually exclusive choices: the same sliding pill as the vehicle tabs. */
function Segments<T extends string>({ label, options, value, onChange }: { label: string; options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return <SegmentedTabs role="radiogroup" label={label} options={options.map((o) => [o.value, o.label] as const)} value={value} onChange={onChange} />;
}

/** Mode, accent and outline colour (the same choices as the desktop Appearance settings), and the deck loop. */
export function AppearanceCard() {
  const { colors, dark } = useTheme();
  const { mode, accent, outline, loopDeck, deckFigures } = useAppearance();
  const scheme = dark ? "dark" : "light";
  const accentLabel = ACCENTS.find((a) => a.id === accent)?.label.toLowerCase();

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text style={[styles.label, { color: colors.text }]}>Mode</Text>
      <Text style={[styles.desc, { color: colors.textSecondary }]}>Light, dark, or follow your phone</Text>
      <Segments label="Colour mode" options={MODES} value={mode} onChange={setMode} />

      <View style={[styles.divider, { borderTopColor: colors.border }]} />

      <Text style={[styles.label, { color: colors.text }]}>Accent</Text>
      <Text style={[styles.desc, { color: colors.textSecondary }]}>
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
      <Text style={[styles.desc, { color: colors.textSecondary }]}>Draw the garage outlines in the text colour or the accent</Text>
      <Segments label="Vehicle outline colour" options={OUTLINES} value={outline} onChange={setOutline} />

      <View style={[styles.divider, { borderTopColor: colors.border }]} />

      <View style={styles.switchRow}>
        <View style={styles.flex}>
          <Text style={[styles.label, { color: colors.text }]}>Loop the garage deck</Text>
          <Text style={[styles.desc, { color: colors.textSecondary, marginBottom: 0 }]}>Swipe past the last card back to the first</Text>
        </View>
        <Toggle
          value={loopDeck}
          onValueChange={setLoopDeck}
          accessibilityLabel="Loop the garage deck"
        />
      </View>

      <View style={[styles.divider, { borderTopColor: colors.border }]} />

      {/* What fills the space under the outline on each deck card */}
      <Text style={[styles.label, { color: colors.text }]}>Figures on the deck</Text>
      <Text style={[styles.desc, { color: colors.textSecondary }]}>
        Pick up to {MAX_DECK_FIGURES}; they show under the outline in the order you pick them
      </Text>
      <View style={styles.figureChips} accessibilityRole="none">
        {DECK_FIGURES.map((f) => {
          const at = deckFigures.indexOf(f.id);
          const on = at >= 0;
          return (
            <Tap
              key={f.id}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={on ? `${f.label}, shown ${at + 1} of ${deckFigures.length}` : f.label}
              onPress={() => {
                haptic.selection();
                setDeckFigures(toggleDeckFigure(deckFigures, f.id));
              }}
              style={styles.figureTarget}
            >
              <View style={[styles.figureChip, on ? { backgroundColor: colors.raised, borderColor: colors.accent } : { borderColor: colors.border }]}>
                {on && <Text style={[styles.figureOrder, { color: colors.accent }]}>{at + 1}</Text>}
                <Text style={[styles.figureChipText, { color: on ? colors.text : colors.textSecondary }]}>{f.label}</Text>
              </View>
            </Tap>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 14, borderWidth: 1, padding: 16 },
  label: { ...TEXT.body },
  desc: { ...TEXT.caption, marginTop: 2, marginBottom: 12 },
  track: { flexDirection: "row", borderRadius: 12, borderWidth: 1, padding: 3 },
  segment: { flex: 1, minHeight: 44, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  segmentText: { ...TEXT.button },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, marginVertical: 16 },
  figureChips: { flexDirection: "row", flexWrap: "wrap", columnGap: 8 },
  figureTarget: { minHeight: 48, justifyContent: "center" },
  figureChip: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  figureOrder: { ...TEXT.label },
  figureChipText: { ...TEXT.caption, fontWeight: "500" },
  swatches: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: TOUCH },
  flex: { flex: 1 },
  swatchHit: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, borderWidth: 2, borderColor: "transparent", alignItems: "center", justifyContent: "center" },
  swatch: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
});
