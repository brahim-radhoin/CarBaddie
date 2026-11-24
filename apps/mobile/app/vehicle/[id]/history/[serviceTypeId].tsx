import { StyleSheet, FlatList, View, Alert } from "react-native";
import { formatFieldValue } from "@carbaddie/core";
import { Tap } from "@/components/Tap";
import { formatISO } from "@/src/dates";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTheme, TEXT } from "@/src/theme";
import { useLogsForServiceType, useServiceType, useDeleteMaintenanceLog } from "@/src/hooks/useDatabase";
import { Text } from "@/components/Themed";
import type { MaintenanceLogRead } from "@/src/types";
import { useUnits } from "@/src/hooks/useUnits";

export default function ServiceHistoryScreen() {
  const { id: vehicleId, serviceTypeId } = useLocalSearchParams<{ id: string; serviceTypeId: string }>();
  const { colors } = useTheme();
  const router = useRouter();
  const { data: logs } = useLogsForServiceType(vehicleId, serviceTypeId);
  const { data: serviceType } = useServiceType(serviceTypeId);
  const deleteMutation = useDeleteMaintenanceLog();
  const units = useUnits();

  const handleDelete = (logId: string) => {
    Alert.alert("Delete log", "Are you sure?", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => deleteMutation.mutate({ logId, vehicleId: vehicleId! }) },
    ]);
  };

  const renderLog = ({ item }: { item: MaintenanceLogRead }) => (
    <Tap accessibilityRole="button" style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]} onPress={() => router.push(`/vehicle/${vehicleId}/edit-log/${item.id}`)} onLongPress={() => handleDelete(item.id)} activeOpacity={0.7}>
      <View style={styles.row}>
        <Text style={[styles.date, { color: colors.text }]}>{formatISO(item.date)}</Text>
        <Text style={[styles.cost, { color: colors.primary }]}>{units.money(item.cost_cents)}</Text>
      </View>
      <Text style={[styles.mileage, { color: colors.textSecondary }]}>{units.distance(item.mileage)}</Text>
      {item.notes && <Text style={[styles.notes, { color: colors.textSecondary }]} numberOfLines={2}>{item.notes}</Text>}
      {item.custom_field_values.length > 0 && (
        <View style={[styles.fieldsRow, { borderTopColor: colors.border }]}>
          {item.custom_field_values.map((cfv) => (
            <Text key={cfv.id} style={[styles.fieldText, { color: colors.textMuted }]}>
              {cfv.custom_field?.name ?? "Field"}: {cfv.custom_field ? formatFieldValue(cfv.custom_field, cfv.value) : cfv.value}
            </Text>
          ))}
        </View>
      )}
    </Tap>
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {serviceType && <Text style={[styles.header, { color: colors.primary }]}>{serviceType.name} History</Text>}
      <FlatList overScrollMode="never" data={logs ?? []} keyExtractor={(item) => String(item.id)} renderItem={renderLog} contentContainerStyle={styles.list}
        ListEmptyComponent={<Text style={[styles.empty, { color: colors.textSecondary }]}>No logs for this service type yet</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 }, list: { padding: 16 },
  header: { ...TEXT.title, paddingHorizontal: 16, paddingTop: 16 },
  card: { borderRadius: 12, borderWidth: 1, padding: 14, marginBottom: 8 },
  row: { flexDirection: "row", justifyContent: "space-between" },
  date: { ...TEXT.heading }, cost: { ...TEXT.body },
  mileage: { ...TEXT.caption, marginTop: 4 }, notes: { ...TEXT.caption, marginTop: 4 },
  fieldsRow: { borderTopWidth: 1, marginTop: 8, paddingTop: 8 },
  fieldText: { ...TEXT.label, marginBottom: 2 },
  empty: { ...TEXT.caption, textAlign: "center", paddingTop: 40, },
});