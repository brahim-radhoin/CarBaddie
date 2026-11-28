// The garage overview: every vehicle together. This year's spending (all and by vehicle), month by month
// for the whole garage, cost per 1,000 km compared, and one list of what is coming up across them at each
// vehicle's own pace. Figures from core insights.ts, the same as the desktop's garage overview.
import { useMemo } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import {
  computeUpcomingMaintenance,
  drivingPace,
  formatISO,
  garageTimeline,
  logSummaries,
  monthlyActivity,
  projectDueDates,
  summariseGarage,
  todayISO,
  type MonthActivity,
} from "@carbaddie/core";
import { Text } from "@/components/Themed";
import { Tap } from "@/components/Tap";
import { BarRow, InsightCard, MonthByMonth } from "@/components/Insights";
import { ScreenSkeleton } from "@/components/Skeleton";
import { useServiceTypes, useVehicles } from "@/src/hooks/useDatabase";
import { useUnits } from "@/src/hooks/useUnits";
import { TEXT, figures, useTheme } from "@/src/theme";

export default function GarageOverviewScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const units = useUnits();
  const { data: vehicles, isLoading } = useVehicles();
  const { data: types = [] } = useServiceTypes();

  const view = useMemo(() => {
    if (!vehicles) return null;
    const today = todayISO();
    const garage = summariseGarage(vehicles, today);
    // The whole garage, month by month: each vehicle's months added together.
    const months: MonthActivity[] = monthlyActivity({ maintenance_logs: [], odometer_readings: [], fuel_entries: [] }, today);
    for (const v of vehicles) {
      monthlyActivity(v, today).forEach((m, i) => {
        months[i].maintenance_milli += m.maintenance_milli;
        months[i].fuel_milli += m.fuel_milli;
      });
    }
    const timeline = garageTimeline(
      vehicles.map((v) => {
        const items = computeUpcomingMaintenance({ vehicle: v, serviceTypeSummaries: logSummaries(v.maintenance_logs), allServiceTypes: types, distanceUnit: units.unit });
        return { vehicleId: v.id, vehicle: `${v.make} ${v.model}`.trim(), due: projectDueDates(items, drivingPace(v, today), today) };
      }),
    );
    return { garage, months, timeline };
  }, [vehicles, types, units.unit]);

  if (isLoading || !view) return <ScreenSkeleton />;
  const { garage, months, timeline } = view;
  const maint = garage.vehicles.reduce((s, v) => s + v.year_maintenance_milli, 0);
  const fuel = garage.vehicles.reduce((s, v) => s + v.year_fuel_milli, 0);
  const top = Math.max(1, ...garage.vehicles.map((v) => v.year_maintenance_milli + v.year_fuel_milli));
  const year = todayISO().slice(0, 4);

  return (
    <ScrollView overScrollMode="never" style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content}>
      <InsightCard title={`This year (${year})`}>
        <Text style={[styles.label, { color: colors.textMuted }]}>All vehicles</Text>
        <Text style={[styles.figure, figures, { color: colors.text }]}>{units.money(garage.year_total_milli)}</Text>
        <Text style={[styles.caption, figures, { color: colors.textSecondary }]}>
          Maintenance {units.money(maint)} · Fuel {units.money(fuel)}
        </Text>
      </InsightCard>

      <MonthByMonth activity={months} units={units} />

      {garage.vehicles.length > 0 && (
        <InsightCard title="By vehicle" aside="This year">
          {garage.vehicles.map((v) => (
            <Tap key={v.id} accessibilityRole="button" accessibilityHint="Opens this vehicle" onPress={() => router.push(`/vehicle/${v.id}`)}>
              <BarRow
                label={v.name}
                value={units.money(v.year_maintenance_milli + v.year_fuel_milli)}
                share={(v.year_maintenance_milli + v.year_fuel_milli) / top}
                detail={v.cost_per_km_milli != null ? units.perThousand(v.cost_per_km_milli) : "Starting odometer not set"}
              />
            </Tap>
          ))}
        </InsightCard>
      )}

      <InsightCard title="Coming up">
        {timeline.length === 0 ? (
          <Text style={[styles.caption, { color: colors.textSecondary }]}>Nothing is due yet</Text>
        ) : (
          timeline.map((d) => (
            <Tap
              key={`${d.vehicleId}-${d.serviceTypeId}`}
              accessibilityRole="button"
              accessibilityHint="Opens this vehicle"
              onPress={() => router.push(`/vehicle/${d.vehicleId}`)}
              style={styles.row}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: colors.textMuted }]} numberOfLines={1}>{d.vehicle}</Text>
                <Text style={[styles.body, { color: colors.text }]} numberOfLines={1}>{d.name}</Text>
              </View>
              <Text style={[styles.body, figures, { color: d.status === "Overdue" ? colors.danger : colors.text }]}>
                {d.status === "Overdue" ? "Now" : formatISO(d.date)}
              </Text>
            </Tap>
          ))
        )}
      </InsightCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40 },
  figure: { ...TEXT.title },
  body: { ...TEXT.body },
  caption: { ...TEXT.caption, marginTop: 2 },
  label: { ...TEXT.label },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56 },
});
