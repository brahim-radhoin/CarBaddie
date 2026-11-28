import { FieldError, useFieldErrors } from "@/components/FieldError";
import { Button, Icon } from "@/components/Controls";
// Fuel for one vehicle, made for logging at the pump: the amount, the price and the odometer, then save.
// The rest (litres typed by hand, a missed fill-up, the station) sits under More details; the figures and
// charts are in the vehicle's Stats tab, Fuel ("Fuel stats" below). Then the latest fill-ups.
import { StyleSheet, View, Alert, ActivityIndicator } from "react-native";
import { Toggle } from "@/components/Toggle";
import { Tap } from "@/components/Tap";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useLocalSearchParams, useRouter } from "expo-router";
import Animated, { LayoutAnimationConfig } from "react-native-reanimated";
import { ROW_ENTER, ROW_EXIT, ROW_LAYOUT } from "@/src/motion";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ValidationError,
  moneyToInput,
  computeFuelStats,
  formatISO,
  fuelPriceOf,
  fuelTypeLabel,
  vehicleFuelType,
  parseMoney,
  parseWholeNumber,
  todayISO as localToday,
  volumeFromCost,
  volumeToInput,
  type FuelEntryRead,
} from "@carbaddie/core";
import { DateField } from "@/components/DateField";
import { ScreenSkeleton } from "@/components/Skeleton";
import { PlaceField } from "@/components/PlaceField";
import { Text, TextInput } from "@/components/Themed";
import { useTheme, figures, type Palette, TEXT } from "@/src/theme";
import { useVehicle, useAddFuelEntry, useDeleteFuelEntry, useFuelPrice, useSetFuelPrice, useUpdateFuelEntry } from "@/src/hooks/useDatabase";
import { useUnits } from "@/src/hooks/useUnits";
import { useHistoryChecks } from "@/src/hooks/useHistoryChecks";

export default function FuelScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { data: vehicle } = useVehicle(id);
  const addMutation = useAddFuelEntry();
  const updateMutation = useUpdateFuelEntry();
  const deleteMutation = useDeleteFuelEntry();
  const units = useUnits();
  const [editing, setEditing] = useState<FuelEntryRead | null>(null);
  const checks = useHistoryChecks(vehicle, { fuelEntryId: editing?.id });
  const scrollRef = useRef<{ scrollTo: (o: { y: number; animated?: boolean }) => void } | null>(null);
  const form = useFieldErrors(scrollRef);
  const saving = addMutation.isPending || updateMutation.isPending;
  const stats = useMemo(() => computeFuelStats(vehicle?.fuel_entries ?? []), [vehicle?.fuel_entries]);
  const router = useRouter();
  const [more, setMore] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const [date, setDate] = useState(() => localToday());
  const [mileage, setMileage] = useState("");
  const [volume, setVolume] = useState("");
  const [cost, setCost] = useState("");
  const [fullTank, setFullTank] = useState(true);
  const [missed, setMissed] = useState(false);
  const [station, setStation] = useState("");

  // Where the price is fixed people ask for an amount ("20 dinars of fuel"): the price per litre is
  // remembered (synced), the litres are worked out from the amount, and typing litres overrides it.
  // The vehicle's fuel type picks the price: one price per type, shared by every vehicle on it.
  const fuelType = vehicleFuelType({ fuel_type: vehicle?.fuel_type });
  const { data: savedPrice = null } = useFuelPrice(fuelType);
  const setFuelPrice = useSetFuelPrice();
  const lastEntry = vehicle?.fuel_entries[0];
  const defaultPrice = savedPrice ?? (lastEntry ? fuelPriceOf(lastEntry.cost_milli, lastEntry.volume_ml) : null);
  const [price, setPrice] = useState("");
  const [priceTouched, setPriceTouched] = useState(false);
  useEffect(() => {
    if (!priceTouched && !editing) setPrice(units.fuelPriceInput(defaultPrice));
  }, [defaultPrice, priceTouched, editing, units]);
  const costMilli = parseMoney(cost, units.currency);
  const priceMicro = units.parseFuelPrice(price);
  const workedOut = costMilli && priceMicro ? volumeFromCost(costMilli, priceMicro) : null;
  // An edit that keeps the amount and the price keeps the fill-up's exact volume.
  const editPrice = editing ? units.fuelPriceInput(fuelPriceOf(editing.cost_milli, editing.volume_ml)) : null;
  const keepsVolume = !!editing && costMilli === editing.cost_milli && price === editPrice;

  const muted = colors.textSecondary;
  const inputStyle = [styles.input, { backgroundColor: colors.card, color: colors.text, borderColor: colors.border }];

  if (!vehicle) {
    return <ScreenSkeleton />;
  }

  const clearForm = () => {
    setEditing(null);
    setMileage("");
    setVolume("");
    setCost("");
    setFullTank(true);
    setMissed(false);
    setStation("");
    setDate(localToday());
    setPriceTouched(false);
    setMore(false);
  };

  const startEdit = (f: FuelEntryRead) => {
    setEditing(f);
    setDate(f.date);
    setMileage(String(units.toDisplay(f.mileage)));
    setVolume("");
    setCost(moneyToInput(f.cost_milli, units.currency));
    setPrice(units.fuelPriceInput(fuelPriceOf(f.cost_milli, f.volume_ml)));
    setPriceTouched(true);
    setFullTank(f.full_tank);
    setMissed(f.missed_previous);
    setStation(f.station ?? "");
    setMore(f.missed_previous || !!f.station);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  const handleSave = () => {
    const typedMileage = parseWholeNumber(mileage);
    // Litres typed win; otherwise they are worked out from the amount and the price.
    const volumeMl = volume.trim() ? units.parseVolume(volume) : keepsVolume ? editing!.volume_ml : workedOut;
    const badPrice = !!price.trim() && priceMicro === null;
    const problems: Record<string, string> = {};
    if (typedMileage === null) problems.mileage = `Enter the odometer in ${units.unit} as a whole number`;
    if (costMilli === null) problems.cost_milli = "Enter the amount paid, e.g. 20";
    if (badPrice) problems.price = `Enter the price of one ${units.volumeLabel}, e.g. 2.525`;
    else if (volumeMl === null) {
      if (volume.trim()) problems.volume_ml = `Enter the fuel in ${units.volumeLabel}, e.g. 42.5`;
      else problems.price = `Enter the price of one ${units.volumeLabel}, or the fuel in ${units.volumeLabel}`;
    }
    if (Object.keys(problems).length > 0) {
      if (problems.volume_ml) setMore(true);
      form.fail(problems);
      return;
    }
    const data = {
      date,
      mileage: units.fromDisplay(typedMileage!, editing?.mileage),
      volume_ml: volumeMl!,
      cost_milli: costMilli!,
      full_tank: fullTank,
      missed_previous: missed,
      station: station.trim() || null,
    };
    // The price typed for a new fill-up becomes the one the form starts from next time.
    const remember = () => {
      if (!editing && priceMicro && priceMicro !== savedPrice && !volume.trim()) setFuelPrice.mutate({ fuelType, price: priceMicro });
    };
    const callbacks = {
      onSuccess: () => {
        remember();
        clearForm();
      },
      onError: (err: Error) => {
        if (form.fromError(err)) return;
        Alert.alert(
          "Could not save",
          err instanceof ValidationError ? Object.values(err.fieldErrors).flat().join("\n") : err.message || "Failed to save.",
        );
      },
    };
    if (editing) updateMutation.mutate({ entryId: editing.id, vehicleId: vehicle.id, data }, callbacks);
    else addMutation.mutate({ vehicleId: vehicle.id, data }, callbacks);
  };

  const handleDelete = (entryId: string, label: string) => {
    Alert.alert("Delete this fill-up?", `${label} will be removed on every synced device.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          if (editing?.id === entryId) clearForm();
          deleteMutation.mutate({ entryId, vehicleId: vehicle.id });
        },
      },
    ]);
  };

  const entries = showAll ? vehicle.fuel_entries : vehicle.fuel_entries.slice(0, RECENT);
  const openStats = () => router.dismissTo({ pathname: "/vehicle/[id]", params: { id: vehicle.id, tab: "stats", part: "fuel" } });

  return (
    <KeyboardAwareScrollView overScrollMode="never"
      ref={scrollRef as never}
      {...form.scrollProps}
      bottomOffset={24}
      keyboardShouldPersistTaps="handled"
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
    >
      <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">{editing ? `Edit fill-up of ${formatISO(editing.date)}` : "Add fill-up"}</Text>

      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.label, { color: colors.text }]}>Amount paid ({units.currency}) *</Text>
          <FieldError form={form} field="cost_milli">
            <TextInput style={inputStyle} value={cost} onChangeText={(t) => { form.clear("cost_milli"); setCost(t); }} keyboardType="decimal-pad" placeholder="e.g. 20" placeholderTextColor={muted} />
          </FieldError>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.label, { color: colors.text }]} numberOfLines={1}>Price per {units.volumeLabel} · {fuelTypeLabel(fuelType)}</Text>
          <FieldError form={form} field="price">
            <TextInput
              style={inputStyle}
              value={price}
              onChangeText={(t) => {
                form.clear("price");
                setPriceTouched(true);
                setPrice(t);
              }}
              keyboardType="decimal-pad"
              placeholder="e.g. 2.525"
              placeholderTextColor={muted}
            />
          </FieldError>
        </View>
      </View>
      <Text style={[styles.fieldHint, figures, { color: muted }]}>
        {volume.trim() ? `${volume.trim()} ${units.volumeLabel} as typed` : workedOut != null ? `${volumeToInput(workedOut, units.volumeUnit)} ${units.volumeLabel} of fuel` : "The fuel is worked out from the amount and the price"}
      </Text>

      <Text style={[styles.label, { color: colors.text }]}>Odometer ({units.unit}) *</Text>
      <FieldError form={form} field="mileage">
        <TextInput
          style={inputStyle}
          value={mileage}
          onChangeText={(t) => { form.clear("mileage"); setMileage(t); }}
          keyboardType="number-pad"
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
        <DateField label="Fill-up date" value={date} onChange={(d) => { form.clear("date"); setDate(d); }} min={checks.minDate} max={checks.maxDate} />
      </FieldError>

      <View style={[styles.switchRow, { borderColor: colors.border }]}>
        <Text style={[styles.switchLabel, { color: colors.text }]}>Full tank</Text>
        <Toggle value={fullTank} onValueChange={setFullTank} accessibilityLabel="Full tank" />
      </View>

      <Tap accessibilityRole="button" accessibilityState={{ expanded: more }} onPress={() => setMore(!more)} style={styles.moreBtn}>
        <Text style={[styles.moreText, { color: colors.text }]}>More details</Text>
        <Icon name={more ? "chevronDown" : "chevron"} color={colors.textMuted} size={18} />
      </Tap>
      {more && (
        <>
          <Text style={[styles.label, { color: colors.text }]}>Fuel ({units.volumeLabel})</Text>
          <FieldError form={form} field="volume_ml">
            <TextInput
              style={inputStyle}
              value={volume}
              onChangeText={(t) => { form.clear("volume_ml"); form.clear("price"); setVolume(t); }}
              keyboardType="decimal-pad"
              placeholder={workedOut != null ? volumeToInput(workedOut, units.volumeUnit) : "e.g. 42.5"}
              placeholderTextColor={muted}
            />
          </FieldError>
          <Text style={[styles.fieldHint, { color: muted }]}>Type it to use the pump's figure instead</Text>

          <View style={[styles.switchRow, { borderColor: colors.border }]}>
            <Text style={[styles.switchLabel, { color: colors.text }]}>Missed a fill-up before this one</Text>
            <Toggle value={missed} onValueChange={setMissed} accessibilityLabel="Missed a fill-up before this one" />
          </View>

          <Text style={[styles.label, { color: colors.text }]}>Station</Text>
          <FieldError form={form} field="station">
            <PlaceField kind="station" value={station} onChange={setStation} placeholder="Optional" inputStyle={inputStyle} />
          </FieldError>
        </>
      )}

      <Tap
        accessibilityRole="button"
        style={[styles.saveBtn, { backgroundColor: colors.primary }]}
        onPress={handleSave}
        disabled={saving}
        activeOpacity={0.8}
      >
        {saving ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.saveBtnText}>{editing ? "Save changes" : "Save fill-up"}</Text>}
      </Tap>
      {editing && (
        <Tap accessibilityRole="button" style={[styles.cancelBtn, { borderColor: colors.border }]} onPress={clearForm} activeOpacity={0.8}>
          <Text style={[styles.cancelBtnText, { color: colors.text }]}>Cancel</Text>
        </Tap>
      )}

      <Button label="Fuel stats" variant="outline" onPress={openStats} style={styles.statsBtn} />

      <Text style={[styles.sectionTitle, { color: colors.text }]} accessibilityRole="header">Latest fill-ups</Text>
      {vehicle.fuel_entries.length === 0 ? (
        <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.emptyText, { color: muted }]}>No fill-ups yet</Text>
        </View>
      ) : null}
      <LayoutAnimationConfig skipEntering>
      {vehicle.fuel_entries.length > 0 && (
        entries.map((f) => {
          const reading = stats.consumption.get(f.id);
          const status = reading != null ? units.consumption(reading) : f.full_tank ? null : "Partial fill";
          return (
            <Animated.View key={f.id} entering={ROW_ENTER} exiting={ROW_EXIT} layout={ROW_LAYOUT} style={[styles.entryCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={{ flex: 1 }}>
                <View style={styles.entryTop}>
                  <Text style={[styles.entryMain, figures, { color: colors.text }]}>{units.volume(f.volume_ml)} · {units.money(f.cost_milli)}</Text>
                  <Text style={[styles.entryDate, { color: muted }]}>{formatISO(f.date)}</Text>
                </View>
                <Text style={[styles.entryDetail, figures, { color: muted }]}>
                  {units.distance(f.mileage)} · {units.unitPrice(f.cost_milli, f.volume_ml)}
                </Text>
                {(status || f.missed_previous) && (
                  <Text style={[styles.entryDetail, figures, { color: colors.text }]}>
                    {[status, f.missed_previous ? "after a missed fill-up" : null].filter(Boolean).join(" · ")}
                  </Text>
                )}
                {f.station && <Text style={[styles.entryDetail, { color: muted }]} numberOfLines={1}>{f.station}</Text>}
              </View>
              <View style={styles.entryActions}>
              <Tap
                accessibilityRole="button"
                accessibilityLabel={`Edit fill-up of ${formatISO(f.date)}`}
                style={[styles.editBtn, { borderColor: colors.border }]}
                onPress={() => startEdit(f)}
                activeOpacity={0.7}
              >
                <Text style={[styles.editBtnText, { color: colors.text }]}>Edit</Text>
              </Tap>
              <Tap
                accessibilityRole="button"
                accessibilityLabel={`Delete fill-up of ${formatISO(f.date)}`}
                style={styles.deleteBtn}
                onPress={() => handleDelete(f.id, `${units.volume(f.volume_ml)} on ${formatISO(f.date)}`)}
                activeOpacity={0.7}
              >
                <Text style={styles.deleteBtnText}>Delete</Text>
              </Tap>
              </View>
            </Animated.View>
          );
        })
      )}
      </LayoutAnimationConfig>
      {vehicle.fuel_entries.length > RECENT && (
        <Button
          label={showAll ? "Show fewer" : `Show all ${vehicle.fuel_entries.length}`}
          variant="outline"
          onPress={() => setShowAll(!showAll)}
        />
      )}
    </KeyboardAwareScrollView>
  );
}

/** Fill-ups listed before "Show all". */
const RECENT = 5;

const makeStyles = (colors: Palette) => StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 20, paddingBottom: 50 },
  title: { ...TEXT.title },
  moreBtn: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8 },
  moreText: { ...TEXT.button },
  statsBtn: { marginTop: 10 },
  sectionTitle: { ...TEXT.heading, marginTop: 28, marginBottom: 10 },
  label: { ...TEXT.label, marginBottom: 6, marginTop: 16 },
  input: { ...TEXT.input, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, },
  row: { flexDirection: "row", gap: 12 },
  warning: { ...TEXT.caption, marginTop: 6 },
  fieldHint: { ...TEXT.caption, marginTop: 6 },
  switchRow: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, borderBottomWidth: 1, marginTop: 8 },
  switchLabel: { ...TEXT.body, flex: 1 },
  saveBtn: { marginTop: 24, borderRadius: 12, paddingVertical: 16, alignItems: "center" },
  saveBtnText: { ...TEXT.button, color: colors.onPrimary, },
  cancelBtn: { marginTop: 10, minHeight: 48, borderRadius: 12, borderWidth: 1, justifyContent: "center", alignItems: "center" },
  cancelBtnText: { ...TEXT.button },
  entryActions: { gap: 6 },
  editBtn: { minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 8, paddingHorizontal: 10, borderWidth: 1 },
  editBtnText: { ...TEXT.label },
  emptyCard: { borderRadius: 12, borderWidth: 1, padding: 20, alignItems: "center" },
  emptyText: { ...TEXT.caption },
  entryCard: { borderRadius: 12, borderWidth: 1, padding: 14, marginBottom: 8, flexDirection: "row", alignItems: "center", gap: 10 },
  entryTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  entryMain: { ...TEXT.heading, flexShrink: 1 },
  entryDate: { ...TEXT.label },
  entryDetail: { ...TEXT.label, marginTop: 3 },
  deleteBtn: { minHeight: 48, justifyContent: "center", alignItems: "center", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: colors.dangerBg, borderWidth: 1, borderColor: colors.border },
  deleteBtnText: { ...TEXT.label, color: colors.danger, },
});
