import { FieldError, useFieldErrors } from "@/components/FieldError";
import { StyleSheet, View, Alert, ActivityIndicator } from "react-native";
import { Tap } from "@/components/Tap";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { formatISO } from "@/src/dates";
import { DateField } from "@/components/DateField";
import { useLocalSearchParams, useRouter } from "expo-router";
import Animated, { LayoutAnimationConfig } from "react-native-reanimated";
import { ROW_ENTER, ROW_EXIT, ROW_LAYOUT } from "@/src/motion";
import { useTheme, type Palette, TEXT } from "@/src/theme";
import { ValidationError, parseWholeNumber, todayISO as localToday } from "@carbaddie/core";
import { useVehicle, useAddOdometerReading, useDeleteOdometerReading } from "@/src/hooks/useDatabase";
import { ScreenSkeleton } from "@/components/Skeleton";
import { Text, TextInput } from "@/components/Themed";
import { useState, useMemo } from "react";
import { useUnits } from "@/src/hooks/useUnits";
import { useHistoryChecks } from "@/src/hooks/useHistoryChecks";

/**
 * Add an odometer reading between services, and list / delete the vehicle's readings. Opened from the deck's
 * Odometer figure (`?quick=1`) it is a quick update: the field is focused and saving goes back to the deck.
 */
export default function OdometerScreen() {
  const { id, quick } = useLocalSearchParams<{ id: string; quick?: string }>();
  const router = useRouter();
  const { colors } = useTheme();

  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { data: vehicle } = useVehicle(id);
  const addMutation = useAddOdometerReading();
  const deleteMutation = useDeleteOdometerReading();
  const units = useUnits();
  const checks = useHistoryChecks(vehicle);

  const [date, setDate] = useState(() => localToday());
  const [mileage, setMileage] = useState("");
  const [note, setNote] = useState("");
  const form = useFieldErrors();

  const inputStyle = [styles.input, { backgroundColor: colors.card, color: colors.text, borderColor: colors.border }];
  const muted = colors.textSecondary;

  if (!vehicle) {
    return <ScreenSkeleton />;
  }

  const handleSave = () => {
    const typed = parseWholeNumber(mileage);
    if (typed === null) {
      form.fail({ mileage: `Enter the odometer in ${units.unit} as a whole number, e.g. 55000` });
      return;
    }
    addMutation.mutate(
      { vehicleId: vehicle.id, data: { date: date.trim(), mileage: units.fromDisplay(typed), note: note.trim() || null } },
      {
        onSuccess: () => {
          if (quick === "1" && router.canGoBack()) return router.back();
          setMileage("");
          setNote("");
          setDate(localToday());
        },
        onError: (err) => {
          if (form.fromError(err)) return;
          Alert.alert(
            "Could not save",
            err instanceof ValidationError ? Object.values(err.fieldErrors).flat().join("\n") : err.message || "Failed to save.",
          );
        },
      },
    );
  };

  const handleDelete = (readingId: string, label: string) => {
    Alert.alert("Delete reading", `Delete ${label}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => deleteMutation.mutate({ readingId, vehicleId: vehicle.id }),
      },
    ]);
  };

  return (
    <KeyboardAwareScrollView overScrollMode="never" bottomOffset={24} keyboardShouldPersistTaps="handled" style={[styles.container, { backgroundColor: colors.background }]} contentContainerStyle={styles.content}>
      <View style={[styles.currentCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.currentLabel, { color: muted }]}>Current odometer</Text>
        <Text style={[styles.currentValue, { color: colors.text }]}>
          {vehicle.current_mileage != null ? units.distance(vehicle.current_mileage) : "Unknown"}
        </Text>
        <Text style={[styles.currentHint, { color: muted }]}>
          The highest of the starting odometer, service logs, fill-ups and readings.
        </Text>
      </View>

      <Text style={[styles.label, { color: colors.text }]}>Odometer ({units.unit}) *</Text>
      <FieldError form={form} field="mileage">
        <TextInput
          style={inputStyle}
          value={mileage}
          onChangeText={(t) => { form.clear("mileage"); setMileage(t); }}
          keyboardType="number-pad"
          autoFocus={quick === "1"}
          placeholder={vehicle.current_mileage != null ? String(units.toDisplay(vehicle.current_mileage)) : "e.g. 55000"}
          placeholderTextColor={muted}
        />
      </FieldError>
      {(() => {
        const warning = checks.odometerWarning(date, mileage);
        return warning ? <Text style={[styles.warning, { color: colors.warn }]}>{warning}</Text> : null;
      })()}

      <Text style={[styles.label, { color: colors.text }]}>Date *</Text>
      <FieldError form={form} field="date">
        <DateField label="Reading date" value={date} onChange={(d) => { form.clear("date"); setDate(d); }} min={checks.minDate} max={checks.maxDate} />
      </FieldError>

      <Text style={[styles.label, { color: colors.text }]}>Note</Text>
      <FieldError form={form} field="note">
        <TextInput style={inputStyle} value={note} onChangeText={setNote} placeholder="Optional" placeholderTextColor={muted} />
      </FieldError>

      <Tap accessibilityRole="button"
        style={[styles.saveBtn, { backgroundColor: colors.primary }]}
        onPress={handleSave}
        disabled={addMutation.isPending}
        activeOpacity={0.8}
      >
        {addMutation.isPending ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.saveBtnText}>Save reading</Text>}
      </Tap>

      <Text style={[styles.sectionTitle, { color: colors.text }]}>Readings ({vehicle.odometer_readings.length})</Text>
      {vehicle.odometer_readings.length === 0 ? (
        <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.emptyText, { color: muted }]}>No odometer readings yet</Text>
        </View>
      ) : null}
      <LayoutAnimationConfig skipEntering>
      {vehicle.odometer_readings.length > 0 && (
        vehicle.odometer_readings.map((r) => (
          <Animated.View key={r.id} entering={ROW_ENTER} exiting={ROW_EXIT} layout={ROW_LAYOUT} style={[styles.readingCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={{ flex: 1 }}>
              <View style={styles.readingTop}>
                <Text style={[styles.readingMileage, { color: colors.text }]}>{units.distance(r.mileage)}</Text>
                <Text style={[styles.readingDate, { color: muted }]}>{formatISO(r.date)}</Text>
              </View>
              {r.note && (
                <Text style={[styles.readingNote, { color: muted }]} numberOfLines={2}>
                  {r.note}
                </Text>
              )}
            </View>
            <Tap accessibilityRole="button"
              style={styles.deleteBtn}
              onPress={() => handleDelete(r.id, `${units.distance(r.mileage)} on ${formatISO(r.date)}`)}
              activeOpacity={0.7}
            >
              <Text style={styles.deleteBtnText}>Delete</Text>
            </Tap>
          </Animated.View>
        ))
      )}
      </LayoutAnimationConfig>
    </KeyboardAwareScrollView>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 20, paddingBottom: 50 },
  currentCard: { borderRadius: 16, borderWidth: 1, padding: 16, alignItems: "center" },
  currentLabel: { ...TEXT.label },
  currentValue: { ...TEXT.title, marginTop: 4 },
  currentHint: { ...TEXT.caption, marginTop: 4, textAlign: "center" },
  label: { ...TEXT.label, marginBottom: 6, marginTop: 16 },
  input: { ...TEXT.input, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, },
  warning: { ...TEXT.caption, marginTop: 6 },
  saveBtn: { marginTop: 24, borderRadius: 12, paddingVertical: 16, alignItems: "center" },
  saveBtnText: { ...TEXT.button, color: colors.onPrimary, },
  sectionTitle: { ...TEXT.heading, marginTop: 28, marginBottom: 10 },
  emptyCard: { borderRadius: 12, borderWidth: 1, padding: 20, alignItems: "center" },
  emptyText: { ...TEXT.caption },
  readingCard: { borderRadius: 12, borderWidth: 1, padding: 14, marginBottom: 8, flexDirection: "row", alignItems: "center", gap: 10 },
  readingTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  readingMileage: { ...TEXT.heading },
  readingDate: { ...TEXT.label },
  readingNote: { ...TEXT.caption, marginTop: 4 },
  deleteBtn: { minHeight: 48, justifyContent: "center", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: colors.dangerBg, borderWidth: 1, borderColor: colors.border },
  deleteBtnText: { ...TEXT.label, color: colors.danger, },
});
