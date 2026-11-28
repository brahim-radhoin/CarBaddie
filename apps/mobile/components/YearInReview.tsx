// The year in review on the Stats tab: one calendar year next to the year before, with a year switcher.
// Same figures and words as the desktop card (core maintenance/year.ts). Changing the year rolls every figure,
// top to bottom: the two big ones together, then each row ROW_STAGGER later, none waiting for the one before.
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { changeFromLastYear, parseISO, summariseYear, todayISO, type VehicleRead } from "@carbaddie/core";
import { Text } from "@/components/Themed";
import { IconButton } from "@/components/Controls";
import { RollingNumber } from "@/components/RollingNumber";
import { useTheme, figures, TEXT } from "@/src/theme";
import { useUnits } from "@/src/hooks/useUnits";

/** Between one row of the panel starting to roll and the next. */
const ROW_STAGGER = 120;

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
          <RollingNumber text={String(year)} style={[styles.year, figures, { color: colors.text }]} />
          <IconButton name="chevron" label="Later year" disabled={newer === undefined} onPress={() => newer !== undefined && setYear(newer)} />
        </View>
      </View>

      <View style={styles.pair}>
        <View style={styles.cell}>
          <Text style={[styles.label, { color: muted }]}>Total spent</Text>
          <RollingNumber text={units.money(y.spent_cents)} style={[styles.big, figures, { color: colors.text }]} />
          <RollingNumber text={spentChange ?? "Nothing to compare with yet"} style={[styles.hint, { color: muted }]} />
        </View>
        <View style={styles.cell}>
          <Text style={[styles.label, { color: muted }]}>Fuel spent</Text>
          <RollingNumber text={units.money(y.fuel_spent_cents)} style={[styles.big, figures, { color: colors.text }]} />
          <RollingNumber text={fuelChange ?? (y.fuel_volume_ml ? units.volume(y.fuel_volume_ml) : "No fill-ups")} style={[styles.hint, { color: muted }]} />
        </View>
      </View>

      <View style={[styles.rows, { borderTopColor: colors.border }]}>
        <Row label="Visits" value={String(y.visits)} delay={ROW_STAGGER} colors={colors} />
        <Row label="Driven" value={y.distance_km != null ? units.distance(y.distance_km) : "Not known"} delay={ROW_STAGGER * 2} colors={colors} />
        <Row label="Maintenance" value={y.maintenance_per_km_cents != null ? units.perThousand(y.maintenance_per_km_cents) : "Not known"} delay={ROW_STAGGER * 3} colors={colors} />
        <Row label="Average consumption" value={y.average_l_per_100km != null ? units.consumption(y.average_l_per_100km) : "Not yet"} delay={ROW_STAGGER * 4} colors={colors} />
        <Row
          label="Most spent on"
          name={y.top_service?.name}
          value={y.top_service ? units.money(y.top_service.total_cents) : "Nothing yet"}
          delay={ROW_STAGGER * 5}
          colors={colors}
        />
      </View>
    </View>
  );
}

/** One row: label, then its figure rolling (a name before it, like "Brakes ·", is cut short, not the figure). */
function Row({ label, name, value, delay, colors }: { label: string; name?: string; value: string; delay: number; colors: ReturnType<typeof useTheme>["colors"] }) {
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}: ${name ? `${name}, ` : ""}${value}`}>
      <Text style={[styles.rowLabel, { color: colors.textSecondary }]}>{label}</Text>
      <View style={styles.rowRight}>
        {name ? <Text style={[styles.rowValue, styles.rowName, { color: colors.text }]} numberOfLines={1}>{name} · </Text> : null}
        <RollingNumber text={value} delay={delay} style={[styles.rowValue, figures, { color: colors.text }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 14, borderWidth: 1, padding: 14, marginBottom: 12 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { ...TEXT.heading },
  switcher: { flexDirection: "row", alignItems: "center" },
  year: { ...TEXT.heading, minWidth: 44, textAlign: "center" },
  pair: { flexDirection: "row", gap: 12, marginTop: 6 },
  cell: { flex: 1 },
  label: { ...TEXT.label },
  big: { ...TEXT.title, marginTop: 2 },
  hint: { ...TEXT.caption, marginTop: 2 },
  rows: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: 12, paddingTop: 4 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 36, gap: 12 },
  rowLabel: { ...TEXT.caption },
  rowRight: { flexShrink: 1, flexDirection: "row", alignItems: "center", justifyContent: "flex-end" },
  rowName: { flexShrink: 1 },
  rowValue: { ...TEXT.body, textAlign: "right" },
});
