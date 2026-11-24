// The year in review on the Costs tab: one calendar year next to the year before, with a year switcher.
// Same figures and words as the desktop card (core maintenance/year.ts).
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { changeFromLastYear, parseISO, summariseYear, todayISO, type VehicleRead } from "@carbaddie/core";
import { Text } from "@/components/Themed";
import { IconButton } from "@/components/Controls";
import { RollingNumber } from "@/components/RollingNumber";
import { useTheme, figures } from "@/src/theme";
import { useUnits } from "@/src/hooks/useUnits";

export function YearInReview({ vehicle }: { vehicle: VehicleRead }) {
  const { colors } = useTheme();
  const units = useUnits();
  const thisYear = parseISO(todayISO())?.y ?? new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const y = useMemo(() => summariseYear(vehicle, year, thisYear), [vehicle, year, thisYear]);
  const i = y.years.indexOf(year);
  const older = y.years[i + 1];
  const newer = i > 0 ? y.years[i - 1] : undefined;
  const spentChange = changeFromLastYear(y.spent_cents, y.last_year_spent_cents);
  const fuelChange = changeFromLastYear(y.fuel_spent_cents, y.last_year_fuel_spent_cents);
  const muted = colors.textMuted;

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]} accessibilityLabel={`Year in review, ${year}`}>
      <View style={styles.head}>
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">Year in review</Text>
        <View style={styles.switcher}>
          <IconButton name="chevronLeft" label="Earlier year" disabled={older === undefined} onPress={() => older !== undefined && setYear(older)} />
          <Text style={[styles.year, figures, { color: colors.text }]}>{year}</Text>
          <IconButton name="chevron" label="Later year" disabled={newer === undefined} onPress={() => newer !== undefined && setYear(newer)} />
        </View>
      </View>

      <View style={styles.pair}>
        <View style={styles.cell}>
          <Text style={[styles.label, { color: muted }]}>Total spent</Text>
          <RollingNumber text={units.money(y.spent_cents)} style={[styles.big, figures, { color: colors.text }]} />
          <Text style={[styles.hint, { color: muted }]}>{spentChange ?? "Nothing to compare with yet"}</Text>
        </View>
        <View style={styles.cell}>
          <Text style={[styles.label, { color: muted }]}>Fuel spent</Text>
          <RollingNumber text={units.money(y.fuel_spent_cents)} style={[styles.big, figures, { color: colors.text }]} />
          <Text style={[styles.hint, { color: muted }]}>{fuelChange ?? (y.fuel_volume_ml ? units.volume(y.fuel_volume_ml) : "No fill-ups")}</Text>
        </View>
      </View>

      <View style={[styles.rows, { borderTopColor: colors.border }]}>
        <Row label="Visits" value={String(y.visits)} colors={colors} />
        <Row label="Driven" value={y.distance_km != null ? units.distance(y.distance_km) : "Not known"} colors={colors} />
        <Row label="Maintenance" value={y.maintenance_per_km_cents != null ? units.perThousand(y.maintenance_per_km_cents) : "Not known"} colors={colors} />
        <Row label="Average consumption" value={y.average_l_per_100km != null ? units.consumption(y.average_l_per_100km) : "Not yet"} colors={colors} />
        <Row label="Most spent on" value={y.top_service ? `${y.top_service.name} · ${units.money(y.top_service.total_cents)}` : "Nothing yet"} colors={colors} />
      </View>
    </View>
  );
}

function Row({ label, value, colors }: { label: string; value: string; colors: ReturnType<typeof useTheme>["colors"] }) {
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={[styles.rowLabel, { color: colors.textSecondary }]}>{label}</Text>
      <Text style={[styles.rowValue, figures, { color: colors.text }]} numberOfLines={1}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 14, borderWidth: 1, padding: 14, marginBottom: 12 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 15, fontWeight: "600" },
  switcher: { flexDirection: "row", alignItems: "center" },
  year: { fontSize: 15, fontWeight: "600", minWidth: 44, textAlign: "center" },
  pair: { flexDirection: "row", gap: 12, marginTop: 6 },
  cell: { flex: 1 },
  label: { fontSize: 12 },
  big: { fontSize: 22, fontWeight: "600", marginTop: 2 },
  hint: { fontSize: 12, marginTop: 2 },
  rows: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: 12, paddingTop: 4 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 36, gap: 12 },
  rowLabel: { fontSize: 13 },
  rowValue: { fontSize: 13, fontWeight: "500", flexShrink: 1, textAlign: "right" },
});
