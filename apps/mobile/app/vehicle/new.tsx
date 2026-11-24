import { FieldError, useFieldErrors } from "@/components/FieldError";
import { StyleSheet, View, Alert } from "react-native";
import { Tap } from "@/components/Tap";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { DateField } from "@/components/DateField";
import { BodyTypePicker } from "@/components/BodyTypePicker";
import { DEFAULT_FUEL_TYPE, FUEL_TYPES, guessBodyType, parseWholeNumber, todayISO, vehicleStartDate } from "@carbaddie/core";
import { PickerField } from "@/components/PickerField";
import { useRouter } from "expo-router";
import { useTheme, type Palette } from "@/src/theme";
import { useAddVehicle } from "@/src/hooks/useDatabase";
import { Text, TextInput } from "@/components/Themed";
import { useState, useMemo, useRef } from "react";
import { useUnits } from "@/src/hooks/useUnits";

export default function AddVehicleScreen() {
  const { colors } = useTheme();

  const styles = useMemo(() => makeStyles(colors), [colors]);
  const router = useRouter();
  const addMutation = useAddVehicle();
  const units = useUnits();

  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [year, setYear] = useState("");
  const [vin, setVin] = useState("");
  const [mileage, setMileage] = useState("");
  const [acquisitionDate, setAcquisitionDate] = useState("");
  // Until the user picks, the type follows the make (a Yamaha is a motorbike).
  const [pickedType, setPickedType] = useState<string | null>(null);
  const bodyType = pickedType ?? guessBodyType(make);
  // Shown as unleaded until picked; sent only when picked, so unset stays unset (counts as unleaded).
  const [pickedFuel, setPickedFuel] = useState<string | null>(null);
  const fuelType = pickedFuel ?? DEFAULT_FUEL_TYPE;

  const scrollRef = useRef<{ scrollTo: (o: { y: number; animated?: boolean }) => void } | null>(null);
  const form = useFieldErrors(scrollRef);
  const inputStyle = [styles.input, { backgroundColor: colors.card, color: colors.text, borderColor: colors.border }];

  const handleSave = () => {
    if (!make.trim() || !model.trim()) {
      form.fail({
        ...(make.trim() ? {} : { make: "Enter the make" }),
        ...(model.trim() ? {} : { model: "Enter the model" }),
      });
      return;
    }
    const typedYear = year.trim() ? parseWholeNumber(year) : null;
    if (year.trim() && typedYear === null) {
      form.fail({ year: "Enter the model year as four digits, e.g. 2020" });
      return;
    }
    const typedMileage = mileage.trim() ? parseWholeNumber(mileage) : null;
    if (mileage.trim() && typedMileage === null) {
      form.fail({ initial_mileage: "Enter the initial mileage as a whole number, e.g. 50000" });
      return;
    }
    addMutation.mutate(
      {
        make: make.trim(),
        model: model.trim(),
        year: typedYear ?? undefined,
        vin: vin.trim() || null,
        initial_mileage: typedMileage != null ? units.fromDisplay(typedMileage) : undefined,
        acquisition_date: acquisitionDate.trim() || null,
        body_type: bodyType,
        ...(pickedFuel ? { fuel_type: pickedFuel } : {}),
      },
      {
        onSuccess: () => router.back(),
        onError: (err) => { if (!form.fromError(err)) Alert.alert("Could not add vehicle", err.message || "Could not add the vehicle."); },
      }
    );
  };
  const typedYear = parseWholeNumber(year);

  return (
    <KeyboardAwareScrollView ref={scrollRef as never} {...form.scrollProps} bottomOffset={24} keyboardShouldPersistTaps="handled" style={[styles.container, { backgroundColor: colors.background }]} contentContainerStyle={styles.content}>
      <Text style={[styles.label, { color: colors.text }]}>Make *</Text>
      <FieldError form={form} field="make">
        <TextInput style={inputStyle} value={make} onChangeText={(t) => { form.clear("make"); setMake(t); }} placeholder="e.g. Toyota" placeholderTextColor={colors.textMuted} />
      </FieldError>

      <Text style={[styles.label, { color: colors.text }]}>Model *</Text>
      <FieldError form={form} field="model">
        <TextInput style={inputStyle} value={model} onChangeText={(t) => { form.clear("model"); setModel(t); }} placeholder="e.g. Corolla" placeholderTextColor={colors.textMuted} />
      </FieldError>

      <Text style={[styles.label, { color: colors.text }]}>Type</Text>
      <BodyTypePicker value={bodyType} onChange={setPickedType} />

      <Text style={[styles.label, { color: colors.text }]}>Fuel type</Text>
      <PickerField
        title="Fuel type"
        value={fuelType}
        options={FUEL_TYPES.map((t) => ({ value: t.id, label: t.label }))}
        onChange={(v) => v && setPickedFuel(v)}
      />

      <Text style={[styles.label, { color: colors.text }]}>Year</Text>
      <FieldError form={form} field="year">
        <TextInput style={inputStyle} value={year} onChangeText={(t) => { form.clear("year"); setYear(t); }} placeholder="e.g. 2020" placeholderTextColor={colors.textMuted} keyboardType="number-pad" maxLength={4} />
      </FieldError>

      <Text style={[styles.label, { color: colors.text }]}>VIN</Text>
      <FieldError form={form} field="vin">
        <TextInput style={inputStyle} value={vin} onChangeText={(t) => { form.clear("vin"); setVin(t); }} placeholder="Optional VIN" placeholderTextColor={colors.textMuted} autoCapitalize="characters" />
      </FieldError>

      <Text style={[styles.label, { color: colors.text }]}>Initial mileage ({units.unit})</Text>
      <FieldError form={form} field="initial_mileage">
        <TextInput style={inputStyle} value={mileage} onChangeText={(t) => { form.clear("initial_mileage"); setMileage(t); }} placeholder="e.g. 50000" placeholderTextColor={colors.textMuted} keyboardType="number-pad" />
      </FieldError>

      <Text style={[styles.label, { color: colors.text }]}>Acquisition date</Text>
      <FieldError form={form} field="acquisition_date">
        <DateField
          label="Acquisition date"
          value={acquisitionDate}
          onChange={(d) => { form.clear("acquisition_date"); setAcquisitionDate(d); }}
          placeholder="Optional"
          allowClear
          min={vehicleStartDate(typedYear) ?? undefined}
          max={todayISO()}
        />
      </FieldError>

      <Tap accessibilityRole="button"
        style={[styles.saveBtn, { backgroundColor: colors.primary }]}
        onPress={handleSave}
        disabled={addMutation.isPending}
        activeOpacity={0.8}
      >
        <Text style={styles.saveBtnText}>{addMutation.isPending ? "Saving" : "Add vehicle"}</Text>
      </Tap>
    </KeyboardAwareScrollView>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 20, paddingBottom: 40 },
  label: { fontSize: 13, fontWeight: "600", marginBottom: 6, marginTop: 14 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  dateHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 14, marginBottom: 6 },
  quickDatePill: { minHeight: 40, justifyContent: "center", borderWidth: 1, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  quickDateText: { fontSize: 12, fontWeight: "600" },
  saveBtn: { marginTop: 28, borderRadius: 12, paddingVertical: 16, alignItems: "center" },
  saveBtnText: { color: colors.onPrimary, fontSize: 16, fontWeight: "600" },
});
