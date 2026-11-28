import { useMemo, useRef } from "react";
import { FieldError, useFieldErrors } from "@/components/FieldError";
import React, { useState, useEffect } from "react";
import { StyleSheet, View, Alert, ActivityIndicator } from "react-native";
import { Tap } from "@/components/Tap";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useRouter } from "expo-router";
import { useTheme, type Palette, TEXT } from "@/src/theme";
import {
  useServiceType,
  useServiceTypes,
  useAddServiceType,
  useUpdateServiceType,
  useDeleteServiceType,
} from "@/src/hooks/useDatabase";
import { Text, TextInput } from "@/components/Themed";
import { Icon } from "@/components/Controls";
import { PickerField } from "@/components/PickerField";
import { VEHICLE_KINDS, ZONE_IDS, ZONE_LABEL, parseWholeNumber, serializeVehicleKinds, serviceTypeKinds, serviceTypeZone } from "@carbaddie/core";
import { Toggle } from "@/components/Toggle";
import type { CustomFieldCreate } from "@/src/types";
import { useUnits } from "@/src/hooks/useUnits";

const PART_OPTIONS = ZONE_IDS.map((z) => ({ value: z, label: z === "other" ? "Other" : ZONE_LABEL[z] }));

interface FormField extends CustomFieldCreate {
  _key: string;
}

const FIELD_TYPES: Array<{ type: CustomFieldCreate["field_type"]; label: string }> = [
  { type: "text", label: "Text" },
  { type: "number", label: "Number" },
  { type: "date", label: "Date" },
  { type: "boolean", label: "Yes / No" },
];

export default function ServiceTypeForm({ serviceTypeId }: { serviceTypeId?: string }) {
  const isEdit = !!serviceTypeId;
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const router = useRouter();

  const { data: existing, isLoading: isLoadingExisting } = useServiceType(isEdit ? serviceTypeId : undefined);
  const { data: allServiceTypes = [] } = useServiceTypes();
  const addMutation = useAddServiceType();
  const updateMutation = useUpdateServiceType();
  const deleteMutation = useDeleteServiceType();
  const units = useUnits();
  const scrollRef = useRef<{ scrollTo: (o: { y: number; animated?: boolean }) => void } | null>(null);
  const form = useFieldErrors(scrollRef);

  const [name, setName] = useState("");
  const [intervalKm, setIntervalKm] = useState("");
  const [intervalDays, setIntervalDays] = useState("");
  const [fields, setFields] = useState<FormField[]>([]);
  const [resets, setResets] = useState<string[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  // Only a part the user picks is sent, so one a newer app set is kept.
  const [pickedZone, setPickedZone] = useState<string | null>(null);
  const zone = pickedZone ?? serviceTypeZone(existing ?? { slug: null, zone: null });
  // Which kinds of vehicle it is for; sent only when changed, so kinds a newer app set are kept.
  const [pickedKinds, setPickedKinds] = useState<string[] | null>(null);
  const kinds = pickedKinds ?? serviceTypeKinds(existing ?? { slug: null, vehicle_kinds: null });

  useEffect(() => {
    if (existing) {
      setName(existing.name || "");
      setIntervalKm(existing.recommended_interval_km != null ? String(units.toDisplay(existing.recommended_interval_km)) : "");
      setIntervalDays(existing.recommended_interval_days != null ? String(existing.recommended_interval_days) : "");
      setFields(
        (existing.fields || []).map((f) => ({
          _key: `f-${f.id}-${Math.random()}`,
          id: f.id,
          name: f.name,
          field_type: f.field_type,
          unit: f.unit ?? undefined,
        }))
      );
      setResets(existing.resets || []);
      setSuggestions(existing.suggestions || []);
    }
  }, [existing, units]);

  const inputStyle = [
    styles.input,
    { backgroundColor: colors.card, color: colors.text, borderColor: colors.border },
  ];

  const addField = () => {
    setFields((prev) => [
      ...prev,
      { _key: `new-${Date.now()}-${Math.random()}`, name: "", field_type: "text", unit: "" },
    ]);
  };

  const removeField = (_key: string) => {
    setFields((prev) => prev.filter((f) => f._key !== _key));
  };

  const updateField = (_key: string, updates: Partial<FormField>) => {
    setFields((prev) => prev.map((f) => (f._key === _key ? { ...f, ...updates } : f)));
  };

  const toggleReset = (id: string) => {
    setResets((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSuggestion = (id: string) => {
    setSuggestions((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSave = () => {
    const problems: Record<string, string> = {};
    if (!name.trim()) problems.name = "Enter a name";

    const cleanedFields: CustomFieldCreate[] = fields
      .filter((f) => f.name.trim().length > 0)
      .map((f) => ({
        id: f.id,
        name: f.name.trim(),
        field_type: f.field_type,
        unit: f.unit?.trim() ? f.unit.trim() : undefined,
      }));

    const km = intervalKm.trim() ? parseWholeNumber(intervalKm) : null;
    const days = intervalDays.trim() ? parseWholeNumber(intervalDays) : null;
    if (intervalKm.trim() && km === null) problems.recommended_interval_km = "Enter a whole number, e.g. 10000";
    if (intervalDays.trim() && days === null) problems.recommended_interval_days = "Enter a whole number, e.g. 180";
    if (Object.keys(problems).length > 0) {
      form.fail(problems);
      return;
    }

    const payload = {
      name: name.trim(),
      recommended_interval_km: km != null ? units.fromDisplay(km, existing?.recommended_interval_km) : undefined,
      recommended_interval_days: days ?? undefined,
      ...(pickedZone !== null ? { zone: pickedZone } : {}),
      ...(pickedKinds !== null ? { vehicle_kinds: serializeVehicleKinds(pickedKinds) } : {}),
      fields: cleanedFields,
      resets,
      suggestions,
    };

    if (isEdit) {
      updateMutation.mutate(
        { id: serviceTypeId, data: payload },
        {
          onSuccess: () => router.back(),
          onError: (err) => { if (!form.fromError(err)) Alert.alert("Could not save", err.message || "Failed to update service type."); },
        }
      );
    } else {
      addMutation.mutate(payload, {
        onSuccess: () => router.back(),
        onError: (err) => { if (!form.fromError(err)) Alert.alert("Could not save", err.message || "Failed to create service type."); },
      });
    }
  };

  const handleDelete = () => {
    if (!isEdit) return;
    Alert.alert(
      "Delete service type",
      `Delete "${existing?.name || name}"? Historical maintenance logs referencing it will retain their text records.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            deleteMutation.mutate(serviceTypeId, {
              onSuccess: () => router.back(),
              onError: (err) => Alert.alert("Error", err.message || "Failed to delete service type."),
            });
          },
        },
      ]
    );
  };

  const isSaving = addMutation.isPending || updateMutation.isPending;
  const isDeleting = deleteMutation.isPending;

  // Filter out self from resets and suggestions candidates
  const candidateCategories = allServiceTypes.filter((st) => !isEdit || st.id !== serviceTypeId);

  if (isEdit && isLoadingExisting) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <KeyboardAwareScrollView overScrollMode="never" bottomOffset={24} ref={scrollRef as never} {...form.scrollProps}
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {/* Category Name */}
      <Text style={[styles.label, { color: colors.text }]}>Name *</Text>
      <FieldError form={form} field="name">
        <TextInput
          style={inputStyle}
          value={name}
          onChangeText={(t) => { form.clear("name"); setName(t); }}
          placeholder="e.g. Engine Oil & Filter Change"
          placeholderTextColor={colors.textMuted}
        />
      </FieldError>

      {/* Where it sits on the vehicle: its group in lists and its spot on the garage outline */}
      <Text style={[styles.label, { color: colors.text }]}>Part of the vehicle</Text>
      <PickerField title="Part of the vehicle" value={zone} options={PART_OPTIONS} onChange={(z) => setPickedZone(z ?? "other")} />
      <Text style={[styles.hint, { color: colors.textSecondary }]}>Groups it in lists and marks that part on the garage outline</Text>

      {/* Which vehicles it is for: the others don't list it, remind about it or offer it */}
      <Text style={[styles.label, { color: colors.text }]}>For</Text>
      {VEHICLE_KINDS.map((k) => {
        const on = kinds.includes(k.id);
        const last = on && kinds.filter((x) => VEHICLE_KINDS.some((v) => v.id === x)).length === 1;
        return (
          <View key={k.id} style={styles.kindRow}>
            <Text style={[styles.kindText, { color: colors.text }]}>{k.plural}</Text>
            <Toggle
              value={on}
              disabled={last}
              accessibilityLabel={k.plural}
              onValueChange={(v) => setPickedKinds(v ? [...kinds, k.id] : kinds.filter((x) => x !== k.id))}
            />
          </View>
        );
      })}
      <Text style={[styles.hint, { color: colors.textSecondary }]}>Vehicles of other kinds don't list it, unless they already have it logged</Text>

      {/* Interval Targets */}
      <View style={styles.row}>
        <View style={styles.halfCol}>
          <Text style={[styles.label, { color: colors.text }]}>Interval ({units.unit})</Text>
          <FieldError form={form} field="recommended_interval_km">
            <TextInput
              style={inputStyle}
              value={intervalKm}
              onChangeText={(t) => { form.clear("recommended_interval_km"); setIntervalKm(t); }}
              keyboardType="number-pad"
              placeholder="e.g. 10000"
              placeholderTextColor={colors.textMuted}
            />
          </FieldError>
        </View>
        <View style={styles.halfCol}>
          <Text style={[styles.label, { color: colors.text }]}>Interval (days)</Text>
          <FieldError form={form} field="recommended_interval_days">
            <TextInput
              style={inputStyle}
              value={intervalDays}
              onChangeText={(t) => { form.clear("recommended_interval_days"); setIntervalDays(t); }}
              keyboardType="number-pad"
              placeholder="e.g. 180"
              placeholderTextColor={colors.textMuted}
            />
          </FieldError>
        </View>
      </View>

      {/* Resets Section (Inheritance) */}
      <View style={[styles.section, { borderTopColor: colors.border }]}>
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Resets these too</Text>
          {resets.length > 0 && (
            <View style={[styles.badge, { backgroundColor: colors.okBg }]}>
              <Text style={[styles.badgeText, { color: colors.ok }]}>{resets.length} selected</Text>
            </View>
          )}
        </View>
        <Text style={[styles.sectionSubtitle, { color: colors.textSecondary }]}>
          Logging this service also restarts the countdown for these service types
        </Text>

        {candidateCategories.length === 0 ? (
          <Text style={[styles.emptyNote, { color: colors.textSecondary }]}>
            No other service types yet
          </Text>
        ) : (
          <View style={styles.chipGrid}>
            {candidateCategories.map((st) => {
              const selected = resets.includes(st.id);
              return (
                <Tap accessibilityRole="button"
                  key={`reset-${st.id}`}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: selected ? colors.okBg : colors.card,
                      borderColor: selected ? colors.ok : colors.border,
                    },
                  ]}
                  accessibilityState={{ selected }}
                  onPress={() => toggleReset(st.id)}
                  activeOpacity={0.7}
                >
                  {selected && <Icon name="check" color={colors.ok} size={14} />}
                  <Text
                    style={[
                      styles.chipText,
                      { color: selected ? colors.ok : colors.text, fontWeight: selected ? "600" : "500" },
                    ]}
                  >
                    {st.name}
                  </Text>
                </Tap>
              );
            })}
          </View>
        )}
      </View>

      {/* Suggestions Section */}
      <View style={[styles.section, { borderTopColor: colors.border }]}>
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Suggested with this service</Text>
          {suggestions.length > 0 && (
            <View style={[styles.badge, { backgroundColor: colors.warnBg }]}>
              <Text style={[styles.badgeText, { color: colors.warn }]}>{suggestions.length} selected</Text>
            </View>
          )}
        </View>
        <Text style={[styles.sectionSubtitle, { color: colors.textSecondary }]}>
          Offered as extra items of the visit when this service is logged
        </Text>

        {candidateCategories.length === 0 ? (
          <Text style={[styles.emptyNote, { color: colors.textSecondary }]}>
            No other service types yet
          </Text>
        ) : (
          <View style={styles.chipGrid}>
            {candidateCategories.map((st) => {
              const selected = suggestions.includes(st.id);
              return (
                <Tap accessibilityRole="button"
                  key={`sug-${st.id}`}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: selected ? colors.warnBg : colors.card,
                      borderColor: selected ? colors.warn : colors.border,
                    },
                  ]}
                  onPress={() => toggleSuggestion(st.id)}
                  activeOpacity={0.7}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: selected ? colors.warn : colors.text, fontWeight: selected ? "600" : "500" },
                    ]}
                  >
                    {selected ? "★ " : ""}{st.name}
                  </Text>
                </Tap>
              );
            })}
          </View>
        )}
      </View>

      {/* Custom Fields Section */}
      <View style={[styles.section, { borderTopColor: colors.border }]}>
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Custom fields</Text>
          <Tap accessibilityRole="button" onPress={addField} style={styles.addFieldBtn}>
            <Text style={[styles.addFieldBtnText, { color: colors.primary }]}>Add field</Text>
          </Tap>
        </View>
        <Text style={[styles.sectionSubtitle, { color: colors.textSecondary }]}>
          Extra values to record on each log, such as oil viscosity or tire tread depth.
        </Text>

        {fields.length === 0 ? (
          <Text style={[styles.emptyNote, { color: colors.textSecondary }]}>
            No custom fields for this service type.
          </Text>
        ) : (
          fields.map((field, idx) => (
            <View
              key={field._key}
              style={[styles.fieldCard, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <View style={styles.fieldCardHeader}>
                <Text style={[styles.fieldCardIndex, { color: colors.textMuted }]}>
                  Field #{idx + 1}
                </Text>
                <Tap accessibilityRole="button" onPress={() => removeField(field._key)} style={styles.removeFieldBtn}>
                  <Text style={styles.removeFieldBtnText}>Remove</Text>
                </Tap>
              </View>

              <Text style={[styles.subLabel, { color: colors.text }]}>Field name *</Text>
              <TextInput
                style={inputStyle}
                value={field.name}
                onChangeText={(v) => updateField(field._key, { name: v })}
                placeholder="e.g. Viscosity / Pressure"
                placeholderTextColor={colors.textMuted}
              />

              <Text style={[styles.subLabel, { color: colors.text }]}>Field type</Text>
              <View style={styles.typeSelector}>
                {FIELD_TYPES.map((t) => {
                  const isSelected = field.field_type === t.type;
                  return (
                    <Tap accessibilityRole="button"
                      key={t.type}
                      style={[
                        styles.typePill,
                        {
                          backgroundColor: isSelected ? colors.primary : colors.background,
                          borderColor: isSelected ? colors.primary : colors.border,
                        },
                      ]}
                      onPress={() => updateField(field._key, { field_type: t.type })}
                      activeOpacity={0.7}
                    >
                      <Text
                        style={[
                          styles.typePillText,
                          {
                            color: isSelected ? colors.onPrimary : colors.text,
                            fontWeight: isSelected ? "600" : "500",
                          },
                        ]}
                      >
                        {t.label}
                      </Text>
                    </Tap>
                  );
                })}
              </View>

              {(field.field_type === "number" || field.field_type === "text") && (
                <View style={{ marginTop: 8 }}>
                  <Text style={[styles.subLabel, { color: colors.text }]}>Unit of measurement (optional)</Text>
                  <TextInput
                    style={inputStyle}
                    value={field.unit ?? ""}
                    onChangeText={(v) => updateField(field._key, { unit: v })}
                    placeholder="e.g. psi, mm, L, Nm, bar"
                    placeholderTextColor={colors.textMuted}
                  />
                </View>
              )}
            </View>
          ))
        )}
      </View>

      {/* Save Button */}
      <Tap accessibilityRole="button"
        style={[styles.saveBtn, { backgroundColor: colors.primary }]}
        onPress={handleSave}
        disabled={isSaving}
        activeOpacity={0.8}
      >
        {isSaving ? (
          <ActivityIndicator color={colors.onPrimary} size="small" />
        ) : (
          <Text style={styles.saveBtnText}>{isEdit ? "Save changes" : "Create service type"}</Text>
        )}
      </Tap>

      {/* Delete Button (Edit mode only) */}
      {isEdit && (
        <Tap accessibilityRole="button"
          style={styles.deleteBtn}
          onPress={handleDelete}
          disabled={isDeleting}
          activeOpacity={0.8}
        >
          {isDeleting ? (
            <ActivityIndicator color={colors.danger} size="small" />
          ) : (
            <Text style={styles.deleteBtnText}>Delete service type</Text>
          )}
        </Tap>
      )}
    </KeyboardAwareScrollView>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  container: { flex: 1 },
  loadingContainer: { flex: 1, alignItems: "center", justifyContent: "center" },
  content: { padding: 20, paddingBottom: 50 },
  label: { ...TEXT.label, marginBottom: 6, marginTop: 14 },
  hint: { ...TEXT.caption, marginTop: 6 },
  kindRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48 },
  kindText: { ...TEXT.body },
  subLabel: { ...TEXT.label, marginBottom: 4, marginTop: 10 },
  row: { flexDirection: "row", gap: 12 },
  halfCol: { flex: 1 },
  input: {
    ...TEXT.input, borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    },
  section: {
    borderTopWidth: 1,
    marginTop: 24,
    paddingTop: 18,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sectionTitle: { ...TEXT.heading },
  sectionSubtitle: {
    ...TEXT.caption, marginTop: 4,
    marginBottom: 12,
    },
  emptyNote: {
    ...TEXT.caption, marginVertical: 6,
  },
  badge: {
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeText: { ...TEXT.label },
  chipGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 4,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 40,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipText: { ...TEXT.label },
  addFieldBtn: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  addFieldBtnText: { ...TEXT.label },
  fieldCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  fieldCardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  fieldCardIndex: { ...TEXT.label },
  removeFieldBtn: {
    paddingVertical: 2,
    paddingHorizontal: 6,
  },
  removeFieldBtnText: {
    ...TEXT.label, color: colors.danger,
    },
  typeSelector: {
    flexDirection: "row",
    gap: 6,
    marginTop: 4,
  },
  typePill: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 7,
    alignItems: "center",
    justifyContent: "center",
  },
  typePillText: { ...TEXT.label },
  saveBtn: {
    marginTop: 32,
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  saveBtnText: {
    ...TEXT.button, color: colors.onPrimary,
    },
  deleteBtn: {
    marginTop: 12,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    backgroundColor: colors.dangerBg,
  },
  deleteBtnText: {
    ...TEXT.button, color: colors.danger,
    },
});

