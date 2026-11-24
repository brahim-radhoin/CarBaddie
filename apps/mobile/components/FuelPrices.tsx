// Settings: one price per fuel type, shared by every vehicle on that type (synced). Saved when the
// field is left; an empty field forgets the price. Fill-ups start from these and update them.
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { FUEL_TYPES } from "@carbaddie/core";
import { Text, TextInput } from "@/components/Themed";
import { useTheme, TEXT } from "@/src/theme";
import { useUnits } from "@/src/hooks/useUnits";
import { useFuelPrices, useOldFuelPrice, useSetFuelPrice, useSetOldFuelPrice } from "@/src/hooks/useDatabase";

export function FuelPrices() {
  const { colors } = useTheme();
  const units = useUnits();
  const { data: prices = {} } = useFuelPrices();
  const setPrice = useSetFuelPrice();
  const { data: oldPrice = null } = useOldFuelPrice();
  const setOldPrice = useSetOldFuelPrice();
  const unitLabel = `${units.currency}/${units.volumeLabel}`;
  return (
    <View>
      {FUEL_TYPES.map((t) => (
        <PriceRow
          key={t.id}
          label={t.label}
          stored={prices[t.id] ?? null}
          unitLabel={unitLabel}
          toInput={units.fuelPriceInput}
          parse={units.parseFuelPrice}
          onSave={(price) => setPrice.mutate({ fuelType: t.id, price })}
          colors={colors}
        />
      ))}
      {/* The single price from before fuel types: every type without its own still starts from it in the
          fill-up form, so it is shown here while it exists, to correct or clear. */}
      {oldPrice !== null && (
        <>
          <PriceRow
            label="Old price"
            stored={oldPrice}
            unitLabel={unitLabel}
            toInput={units.fuelPriceInput}
            parse={units.parseFuelPrice}
            onSave={(price) => setOldPrice.mutate(price)}
            colors={colors}
          />
          <Text style={[styles.note, { color: colors.textSecondary }]}>
            From before fuel types. A type without its own price starts from it; clear it if it's wrong
          </Text>
        </>
      )}
    </View>
  );
}

function PriceRow({
  label, stored, unitLabel, toInput, parse, onSave, colors,
}: {
  label: string;
  stored: number | null;
  unitLabel: string;
  toInput: (micro: number | null) => string;
  parse: (typed: string) => number | null;
  onSave: (price: number | null) => void;
  colors: ReturnType<typeof useTheme>["colors"];
}) {
  const [text, setText] = useState(toInput(stored));
  useEffect(() => setText(toInput(stored)), [stored, toInput]);
  const commit = () => {
    if (!text.trim()) return stored !== null && onSave(null);
    const price = parse(text);
    if (price === null) return setText(toInput(stored)); // not a price: put back what was there
    if (price !== stored) onSave(price);
  };
  return (
    <View style={[styles.row, { borderTopColor: colors.border }]}>
      <Text style={[styles.label, { color: colors.text }]} numberOfLines={1}>{label}</Text>
      <TextInput
        style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
        value={text}
        onChangeText={setText}
        onEndEditing={commit}
        onBlur={commit}
        keyboardType="decimal-pad"
        placeholder="Not set"
        placeholderTextColor={colors.textMuted}
        accessibilityLabel={`${label} price per ${unitLabel}`}
      />
      <Text style={[styles.unit, { color: colors.textMuted }]}>{unitLabel}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 10, borderTopWidth: StyleSheet.hairlineWidth },
  label: { ...TEXT.body, flex: 1, },
  input: { ...TEXT.input, width: 96, minHeight: 40, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, textAlign: "right" },
  unit: { ...TEXT.label, width: 58, },
  note: { ...TEXT.caption, marginTop: -4, marginBottom: 8 },
});
