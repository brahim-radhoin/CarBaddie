// A vehicle's fuel figures, in the Stats tab's Fuel part (the fill-up screen stays a quick form). The same
// words and order as the desktop's Fuel tab (apps/desktop/src/components/FuelSection.tsx).
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { computeFuelStats, formatISO, fuelTrend, monthlyActivity, todayISO } from "@carbaddie/core";
import { RollingNumber } from "@/components/RollingNumber";
import { FuelTrends } from "@/components/Insights";
import { Text } from "@/components/Themed";
import { TEXT, figures, useTheme } from "@/src/theme";
import { useUnits } from "@/src/hooks/useUnits";
import type { VehicleRead } from "@/src/types";

export function FuelStats({ vehicle }: { vehicle: VehicleRead }) {
  const { colors } = useTheme();
  const units = useUnits();
  const stats = useMemo(() => computeFuelStats(vehicle.fuel_entries), [vehicle.fuel_entries]);
  const trend = useMemo(() => fuelTrend(vehicle.fuel_entries), [vehicle.fuel_entries]);
  const activity = useMemo(() => monthlyActivity(vehicle, todayISO()), [vehicle]);
  const last = vehicle.fuel_entries[0];
  const kpis: [string, string, string][] = [
    [
      "Average consumption",
      stats.average_l_per_100km != null ? units.consumption(stats.average_l_per_100km) : "Not yet",
      stats.average_l_per_100km != null ? `Over ${units.distance(stats.measured_km)}` : "Needs two full tanks",
    ],
    [
      "Last consumption",
      stats.last_l_per_100km != null ? units.consumption(stats.last_l_per_100km) : "Not yet",
      last ? `Last fill-up ${formatISO(last.date)}` : "No fill-ups yet",
    ],
    [
      "Fuel spent",
      units.money(stats.total_cost_milli),
      `${units.volume(stats.total_volume_ml)} in ${stats.fill_ups} ${stats.fill_ups === 1 ? "fill-up" : "fill-ups"}`,
    ],
    [
      `Fuel cost per ${units.unit}`,
      stats.cost_per_km_milli != null ? units.perDistance(stats.cost_per_km_milli) : "Not yet",
      "From full tank to full tank",
    ],
  ];
  return (
    <>
      <View style={styles.grid}>
        {kpis.map(([label, value, hint]) => (
          <View key={label} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]} accessible>
            <Text style={[styles.label, { color: colors.textMuted }]}>{label}</Text>
            <RollingNumber text={value} style={[styles.value, figures, { color: colors.text }]} />
            <Text style={[styles.hint, { color: colors.textSecondary }]}>{hint}</Text>
          </View>
        ))}
      </View>
      <FuelTrends trend={trend} activity={activity} units={units} />
    </>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 12 },
  card: { flexBasis: "47%", flexGrow: 1, borderRadius: 12, borderWidth: 1, padding: 12 },
  label: { ...TEXT.label },
  value: { ...TEXT.heading, marginTop: 4 },
  hint: { ...TEXT.caption, marginTop: 2 },
});
