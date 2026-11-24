import { FieldError, useFieldErrors } from "@/components/FieldError";
import { StyleSheet, View, Alert, ActivityIndicator } from "react-native";
import { Tap } from "@/components/Tap";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { DateField } from "@/components/DateField";
import { BodyTypePicker } from "@/components/BodyTypePicker";
import { FUEL_TYPES, drawableBodyType, parseWholeNumber, todayISO, vehicleFuelType, vehicleStartDate } from "@carbaddie/core";
import { PickerField } from "@/components/PickerField";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTheme, type Palette } from "@/src/theme";
import { useVehicle, useUpdateVehicle, useDeleteVehicle } from "@/src/hooks/useDatabase";
import { Text, TextInput } from "@/components/Themed";
import { useState, useEffect, useMemo, useRef } from "react";
import { useUnits } from "@/src/hooks/useUnits";

export default function EditVehicleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const router = useRouter();
  const { data: vehicle, isLoading: isLoadingVehicle } = useVehicle(id);
  const updateMutation = useUpdateVehicle();
  const deleteMutation = useDeleteVehicle();
  const units = useUnits();

  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [year, setYear] = useState("");
  const [vin, setVin] = useState("");
  const [mileage, setMileage] = useState("");
  const [acquisitionDate, setAcquisitionDate] = useState("");
  // Only what the user changes is sent, so a type this app can't draw (from a newer app) is kept.
  const [pickedType, setPickedType] = useState<string | null>(null);
  const [pickedFuel, setPickedFuel] = useState<string | null>(null);
  const bodyType = pickedType ?? (vehicle ? drawableBodyType(vehicle.body_type, vehicle.make) : "car");
  const fuelType = pickedFuel ?? vehicleFuelType({ fuel_type: vehicle?.fuel_type });

  useEffect(() => {
    if (vehicle) {
      setMake(vehicle.make);
      setModel(vehicle.model);
      setYear(vehicle.year ? String(vehicle.year) : "");
      setVin(vehicle.vin ?? "");
      setMileage(vehicle.initial_mileage != null ? String(units.toDisplay(vehicle.initial_mileage)) : "");
      setAcquisitionDate(vehicle.acquisition_date ?? "");
    }
  }, [vehicle, units]);

  const scrollRef = useRef<{ scrollTo: (o: { y: number; animated?: boolean }) => void } | null>(null);
  const form = useFieldErrors(scrollRef);
  const inputStyle = [styles.input, { backgroundColor: colors.card, color: colors.text, borderColor: colors.border }];
  const typedYear = year.trim() ? parseWholeNumber(year) : null;

  const handleSave = () => {
    if (!make.trim() || !model.trim()) {
      form.fail({
        ...(make.trim() ? {} : { make: "Enter the make" }),
        ...(model.trim() ? {} : { model: "Enter the model" }),
      });
      return;
    }
    if (year.trim() && typedYear === null) {
      form.fail({ year: "Enter the model year as four digits, e.g. 2020" });
      return;
    }
    const typedMileage = mileage.trim() ? parseWholeNumber(mileage) : null;
    if (mileage.trim() && typedMileage === null) {
      form.fail({ initial_mileage: "Enter the initial mileage as a whole number, e.g. 50000" });
      return;
    }
    updateMutation.mutate(
      {
        id: id!,
        data: {
          make: make.trim(),
          model: model.trim(),
          year: typedYear,
          vin: vin.trim() || null,
          initial_mileage: typedMileage != null ? units.fromDisplay(typedMileage, vehicle?.initial_mileage) : null,
          acquisition_date: acquisitionDate.trim() || null,
          ...(pickedType !== null ? { body_type: pickedType } : {}),
          ...(pickedFuel !== null ? { fuel_type: pickedFuel } : {}),
        },
      },
      {
        onSuccess: () => router.back(),
        onError: (err) => { if (!form.fromError(err)) Alert.alert("Could not save", err.message || "Could not save the vehicle."); },
      }
    );
  };

  const handleDelete = () => {
    Alert.alert(
      "Delete vehicle",
      `Are you sure you want to delete ${make || "this vehicle"} ${model}? All logs and interval overrides will be permanently removed.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete vehicle",
          style: "destructive",
          onPress: () => {
            deleteMutation.mutate(id!, {
              onSuccess: () => {
                router.dismissAll();
                router.replace("/(tabs)");
              },
              onError: (err) => { if (!form.fromError(err)) Alert.alert("Error", err.message || "Failed to delete vehicle."); },
            });
          },
        },
      ]
    );
  };

  const isSaving = updateMutation.isPending;
  const isDeleting = deleteMutation.isPending;

  if (isLoadingVehicle) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <KeyboardAwareScrollView ref={scrollRef as never} {...form.scrollProps} bottomOffset={24} keyboardShouldPersistTaps="handled" style={[styles.container, { backgroundColor: colors.background }]} contentContainerStyle={styles.content}>
      <Text style={[styles.label, { color: colors.text }]}>Make *</Text>
      <FieldError form={form} field="make">
        <TextInput style={inputStyle} value={make} onChangeText={(t) => { form.clear("make"); setMake(t); }} />
      </FieldError>

      <Text style={[styles.label, { color: colors.text }]}>Model *</Text>
      <FieldError form={form} field="model">
        <TextInput style={inputStyle} value={model} onChangeText={(t) => { form.clear("model"); setModel(t); }} />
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
        <TextInput style={inputStyle} value={year} onChangeText={(t) => { form.clear("year"); setYear(t); }} keyboardType="number-pad" maxLength={4} placeholder="e.g. 2020" placeholderTextColor={colors.textMuted} />
      </FieldError>

      <Text style={[styles.label, { color: colors.text }]}>VIN</Text>
      <FieldError form={form} field="vin">
        <TextInput style={inputStyle} value={vin} onChangeText={(t) => { form.clear("vin"); setVin(t); }} autoCapitalize="characters" />
      </FieldError>

      <Text style={[styles.label, { color: colors.text }]}>Initial mileage ({units.unit})</Text>
      <FieldError form={form} field="initial_mileage">
        <TextInput style={inputStyle} value={mileage} onChangeText={(t) => { form.clear("initial_mileage"); setMileage(t); }} keyboardType="number-pad" />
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
        disabled={isSaving}
        activeOpacity={0.8}
      >
        {isSaving ? (
          <ActivityIndicator color={colors.onPrimary} size="small" />
        ) : (
          <Text style={styles.saveBtnText}>Save changes</Text>
        )}
      </Tap>

      <View style={[styles.dangerSection, { borderTopColor: colors.border }]}>
        <Text style={styles.dangerTitle}>Danger zone</Text>
        <Tap accessibilityRole="button"
          style={styles.deleteBtn}
          onPress={handleDelete}
          disabled={isDeleting}
          activeOpacity={0.8}
        >
          {isDeleting ? (
            <ActivityIndicator color={colors.danger} size="small" />
          ) : (
            <Text style={styles.deleteBtnText}>Delete vehicle</Text>
          )}
        </Tap>
      </View>
    </KeyboardAwareScrollView>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  container: { flex: 1 },
  loadingContainer: { flex: 1, alignItems: "center", justifyContent: "center" },
  content: { padding: 20, paddingBottom: 50 },
  label: { fontSize: 13, fontWeight: "600", marginBottom: 6, marginTop: 14 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  dateHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 14, marginBottom: 6 },
  quickDatePill: { minHeight: 40, justifyContent: "center", borderWidth: 1, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  quickDateText: { fontSize: 12, fontWeight: "600" },
  saveBtn: { marginTop: 28, borderRadius: 12, paddingVertical: 16, alignItems: "center" },
  saveBtnText: { color: colors.onPrimary, fontSize: 16, fontWeight: "600" },
  dangerSection: { marginTop: 32, paddingTop: 20, borderTopWidth: 1 },
  dangerTitle: { fontSize: 12, fontWeight: "600", color: colors.danger, marginBottom: 10 },
  deleteBtn: { borderRadius: 12, paddingVertical: 14, alignItems: "center", backgroundColor: colors.danger },
  deleteBtnText: { color: colors.background, fontSize: 14, fontWeight: "600" },
});
