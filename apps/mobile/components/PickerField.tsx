import { useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BottomSheet } from "@/components/BottomSheet";
import { haptic } from "@/src/haptics";
import { groupServiceTypes } from "@carbaddie/core";
import { Text, TextInput } from "@/components/Themed";
import { Icon } from "@/components/Controls";
import { TOUCH, useTheme, TEXT } from "@/src/theme";

/** `group`: options next to each other with the same group get one heading above them. */
export type PickerOption = { value: string; label: string; hint?: string; group?: string };

/** Service types as options, under the part of the vehicle they belong to. */
export function serviceTypeOptions(types: readonly { id: string; name: string; slug: string | null; zone: string | null }[]): PickerOption[] {
  return groupServiceTypes(types).flatMap((g) => g.types.map((t) => ({ value: t.id, label: t.name, group: g.label })));
}

/**
 * Choose one option from a list that can be long. Shows the current choice in a field and opens a
 * bottom sheet with search (when there are many options), so nothing has to be swiped sideways.
 */
export function PickerField({
  value,
  options,
  onChange,
  title,
  placeholder = "Select",
  allowClear,
  clearLabel = "None",
  style,
}: {
  value: string | null;
  options: PickerOption[];
  onChange: (value: string | null) => void;
  /** Sheet title and the field's spoken name, e.g. "Service type". */
  title: string;
  placeholder?: string;
  allowClear?: boolean;
  clearLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const current = options.find((o) => o.value === value);
  const searchable = options.length > 8;
  const searchPlaceholder = options.some((o) => o.group) ? "Search by name or part" : "Search";

  // A search matches an option's name or its group (for service types, the part of the vehicle:
  // "brakes" lists everything in Wheels and brakes), the same rule as core searchServiceTypes.
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => o.label.toLowerCase().includes(q) || !!o.group?.toLowerCase().includes(q)) : options;
  }, [options, query]);

  const close = () => setOpen(false);
  const choose = (v: string | null) => {
    if (v !== value) haptic.selection();
    onChange(v);
    close();
  };

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${current ? current.label : "not set"}`}
        accessibilityHint="Opens a list"
        onPress={() => {
          setQuery("");
          setOpen(true);
        }}
        style={({ pressed }) => [
          styles.field,
          { backgroundColor: colors.card, borderColor: colors.border },
          pressed && { backgroundColor: colors.raised },
          style,
        ]}
      >
        <Text style={[styles.fieldText, { color: current ? colors.text : colors.textMuted }]} numberOfLines={1}>
          {current ? current.label : placeholder}
        </Text>
        <Icon name="chevronDown" color={colors.textMuted} size={18} />
      </Pressable>

      <BottomSheet
        visible={open}
        onClose={close}
        closeLabel="Close list"
        style={[styles.sheet, { paddingBottom: insets.bottom + 8 }]}
        header={<Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">{title}</Text>}
      >
            {searchable && (
              <View style={[styles.search, { backgroundColor: colors.raised, borderColor: colors.border }]}>
                <Icon name="search" color={colors.textMuted} size={16} />
                <TextInput
                  style={[styles.searchInput, { color: colors.text }]}
                  value={query}
                  onChangeText={setQuery}
                  placeholder={searchPlaceholder}
                  placeholderTextColor={colors.textMuted}
                  autoCorrect={false}
                  accessibilityLabel={`Search ${title.toLowerCase()}`}
                />
              </View>
            )}
            <FlatList overScrollMode="never"
              data={shown}
              keyExtractor={(o) => o.value}
              keyboardShouldPersistTaps="handled"
              ListHeaderComponent={
                allowClear && !query ? (
                  <Row label={clearLabel} muted selected={value === null} onPress={() => choose(null)} />
                ) : undefined
              }
              ListEmptyComponent={<Text style={[styles.empty, { color: colors.textSecondary }]}>Nothing matches</Text>}
              renderItem={({ item, index }) => (
                <>
                  {item.group && item.group !== shown[index - 1]?.group && (
                    <Text style={[styles.group, { color: colors.textMuted }]} accessibilityRole="header">{item.group}</Text>
                  )}
                  <Row label={item.label} hint={item.hint} selected={item.value === value} onPress={() => choose(item.value)} />
                </>
              )}
            />
      </BottomSheet>
    </>
  );
}

function Row({ label, hint, selected, muted, onPress }: { label: string; hint?: string; selected: boolean; muted?: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { borderBottomColor: colors.border }, pressed && { backgroundColor: colors.raised }]}
    >
      <View style={styles.rowText}>
        <Text style={[styles.rowLabel, { color: muted ? colors.textSecondary : colors.text, fontWeight: selected ? "600" : "400" }]}>{label}</Text>
        {hint ? <Text style={[styles.rowHint, { color: colors.textMuted }]}>{hint}</Text> : null}
      </View>
      {selected && <Icon name="check" color={colors.text} size={18} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: {
    minHeight: TOUCH,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  fieldText: { ...TEXT.body, flex: 1 },
  sheet: { maxHeight: "75%" },
  title: { ...TEXT.heading, marginBottom: 12 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, marginBottom: 8 },
  searchInput: { ...TEXT.input, flex: 1, minHeight: TOUCH, },
  row: { minHeight: TOUCH, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 8 },
  rowText: { flex: 1 },
  rowLabel: { ...TEXT.body },
  rowHint: { ...TEXT.label, marginTop: 2 },
  empty: { ...TEXT.caption, textAlign: "center", paddingVertical: 24, },
  group: { ...TEXT.label, paddingTop: 16, paddingBottom: 4 },
});
