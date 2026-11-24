// A garage or fuel station: type a new one, or tap one used before. Saved names show as chips under
// the field (the most used first, filtered as you type); tapping one fills it in.
import { StyleSheet, View, type StyleProp, type TextStyle } from "react-native";
import { matchPlaces } from "@carbaddie/core";
import { Text, TextInput } from "@/components/Themed";
import { Tap } from "@/components/Tap";
import { useTheme, TEXT } from "@/src/theme";
import { usePlaces } from "@/src/hooks/useDatabase";
import { haptic } from "@/src/haptics";

export function PlaceField({
  kind,
  value,
  onChange,
  placeholder,
  inputStyle,
}: {
  kind: "garage" | "station";
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  inputStyle?: StyleProp<TextStyle>;
}) {
  const { colors } = useTheme();
  const { data: places = [] } = usePlaces(kind);
  const offered = matchPlaces(places, value);
  return (
    <View>
      <TextInput style={inputStyle} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={colors.textMuted} />
      {offered.length > 0 && (
        <View style={styles.chips} accessibilityLabel={kind === "garage" ? "Garages used before" : "Stations used before"}>
          {offered.map((name) => (
            <Tap
              key={name}
              accessibilityRole="button"
              accessibilityLabel={`Use ${name}`}
              onPress={() => {
                haptic.selection();
                onChange(name);
              }}
              style={[styles.chip, { backgroundColor: colors.raised, borderColor: colors.border }]}
            >
              <Text style={[styles.chipText, { color: colors.text }]} numberOfLines={1}>{name}</Text>
            </Tap>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  chip: { minHeight: 36, maxWidth: 220, justifyContent: "center", borderRadius: 18, borderWidth: 1, paddingHorizontal: 12 },
  chipText: { ...TEXT.label },
});
