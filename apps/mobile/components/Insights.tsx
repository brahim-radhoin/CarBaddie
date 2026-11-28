// Insights on the phone: small charts and cards over core insights.ts (the desktop draws the same figures
// with recharts). Charts use the accent only: the main series in the accent, a second one in the accent at
// lower strength. Sentence case, labels above values, the five text styles.
import { useMemo, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, G, Polyline, Rect } from "react-native-svg";
import {
  formatISO,
  type DrivingPace,
  type DueForecast,
  type FuelTrend,
  type MonthActivity,
  type SpendingForecast,
  type ShopSpend,
  type YearSpend,
  type ZoneSpend,
} from "@carbaddie/core";
import { Text } from "@/components/Themed";
import { TEXT, figures, useTheme } from "@/src/theme";
import type { useUnits } from "@/src/hooks/useUnits";

type Units = ReturnType<typeof useUnits>;

export function InsightCard({ title, aside, children }: { title: string; aside?: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">{title}</Text>
        {aside ? <Text style={[styles.label, figures, { color: colors.textMuted }]}>{aside}</Text> : null}
      </View>
      {children}
    </View>
  );
}

/** Bars, one per month, optionally two stacked series (the second in the accent at lower strength). */
export function MonthBars({
  rows, a, b, height = 110, describe,
}: {
  rows: readonly MonthActivity[];
  a: (r: MonthActivity) => number;
  b?: (r: MonthActivity) => number;
  height?: number;
  /** Spoken summary of the chart. */
  describe: string;
}) {
  const { colors } = useTheme();
  const max = Math.max(1, ...rows.map((r) => a(r) + (b ? b(r) : 0)));
  const n = rows.length;
  const slot = 300 / n;
  const bar = slot * 0.62;
  return (
    <View accessible accessibilityLabel={describe}>
      <Svg width="100%" height={height} viewBox={`0 0 300 ${height}`} preserveAspectRatio="none">
        {rows.map((r, i) => {
          const x = i * slot + (slot - bar) / 2;
          const ha = (a(r) / max) * (height - 4);
          const hb = b ? (b(r) / max) * (height - 4) : 0;
          return (
            <G key={r.month}>
              {hb > 0 && <Rect x={x} y={height - ha - hb} width={bar} height={hb} rx={2} fill={colors.accent} opacity={0.4} />}
              {ha > 0 && <Rect x={x} y={height - ha} width={bar} height={ha} rx={2} fill={colors.accent} />}
              {ha + hb === 0 && <Rect x={x} y={height - 2} width={bar} height={2} fill={colors.raised} />}
            </G>
          );
        })}
      </Svg>
      <View style={styles.axis}>
        {rows.map((r, i) => (
          <Text key={r.month} style={[styles.axisLabel, { color: colors.textMuted }]} numberOfLines={1}>
            {i % 3 === n % 3 || i === n - 1 ? r.label : ""}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** A line over time with its first and last values under it; dots on the points. */
export function TrendLine({
  values, format, describe, height = 90,
}: {
  values: readonly { date: string; value: number }[];
  format: (v: number) => string;
  describe: string;
  height?: number;
}) {
  const { colors } = useTheme();
  if (values.length === 0) return null;
  const vs = values.map((v) => v.value);
  const lo = Math.min(...vs);
  const hi = Math.max(...vs);
  const span = hi - lo || 1;
  const pts = values.map((v, i) => {
    const x = values.length === 1 ? 150 : 6 + (i / (values.length - 1)) * 288;
    const y = height - 8 - ((v.value - lo) / span) * (height - 16);
    return [x, y] as const;
  });
  const first = values[0];
  const last = values[values.length - 1];
  return (
    <View accessible accessibilityLabel={describe}>
      <Svg width="100%" height={height} viewBox={`0 0 300 ${height}`} preserveAspectRatio="none">
        {pts.length > 1 && <Polyline points={pts.map(([x, y]) => `${x},${y}`).join(" ")} fill="none" stroke={colors.accent} strokeWidth={2} />}
        {pts.map(([x, y], i) => (
          <Circle key={i} cx={x} cy={y} r={i === pts.length - 1 ? 3.5 : 2} fill={colors.accent} />
        ))}
      </Svg>
      <View style={styles.ends}>
        <View>
          <Text style={[styles.label, { color: colors.textMuted }]}>{formatISO(first.date)}</Text>
          <Text style={[styles.body, figures, { color: colors.textSecondary }]}>{format(first.value)}</Text>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={[styles.label, { color: colors.textMuted }]}>{formatISO(last.date)}</Text>
          <Text style={[styles.body, figures, { color: colors.text }]}>{format(last.value)}</Text>
        </View>
      </View>
    </View>
  );
}

function Legend({ items }: { items: { label: string; strength: 1 | 0.4 }[] }) {
  const { colors } = useTheme();
  return (
    <View style={styles.legend}>
      {items.map((i) => (
        <View key={i.label} style={styles.legendItem}>
          <View style={[styles.swatch, { backgroundColor: colors.accent, opacity: i.strength }]} />
          <Text style={[styles.label, { color: colors.textSecondary }]}>{i.label}</Text>
        </View>
      ))}
    </View>
  );
}

/** Maintenance spent each year, newest first (core spendingByYear), in Stats → Maintenance. */
export function SpentByYear({ years, units }: { years: readonly YearSpend[]; units: Units }) {
  if (years.length === 0) return null;
  const top = Math.max(1, ...years.map((y) => y.total_milli));
  const average = Math.round(years.reduce((s, y) => s + y.total_milli, 0) / years.length);
  return (
    <InsightCard title="Spent by year" aside={`${units.money(average)} a year on average`}>
      {years.map((y) => (
        <BarRow
          key={y.year}
          label={String(y.year)}
          value={units.money(y.total_milli)}
          share={y.total_milli / top}
          detail={`${y.log_count} ${y.log_count === 1 ? "log" : "logs"}`}
        />
      ))}
    </InsightCard>
  );
}

/** One horizontal bar with its label above and amount at the right. */
export function BarRow({ label, value, share, detail }: { label: string; value: string; share: number; detail?: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.barRow} accessible accessibilityLabel={`${label}, ${value}${detail ? `, ${detail}` : ""}`}>
      <View style={styles.between}>
        <Text style={[styles.body, { color: colors.text, flex: 1 }]} numberOfLines={1}>{label}</Text>
        <Text style={[styles.body, figures, { color: colors.text }]}>{value}</Text>
      </View>
      <View style={[styles.track, { backgroundColor: colors.raised }]}>
        <View style={[styles.fill, { width: `${Math.max(2, share * 100)}%`, backgroundColor: colors.accent }]} />
      </View>
      {detail ? <Text style={[styles.label, { color: colors.textMuted }]}>{detail}</Text> : null}
    </View>
  );
}

// ------------------------------------------------------------------
// Cards
// ------------------------------------------------------------------

/** Maintenance and fuel, month by month, for the last twelve months. */
export function MonthByMonth({ activity, units }: { activity: readonly MonthActivity[]; units: Units }) {
  const maint = activity.reduce((s, r) => s + r.maintenance_milli, 0);
  const fuel = activity.reduce((s, r) => s + r.fuel_milli, 0);
  if (maint + fuel === 0) return null;
  return (
    <InsightCard title="Month by month" aside={`${units.money(maint + fuel)} in 12 months`}>
      <Legend items={[{ label: `Maintenance ${units.money(maint)}`, strength: 1 }, { label: `Fuel ${units.money(fuel)}`, strength: 0.4 }]} />
      <MonthBars
        rows={activity}
        a={(r) => r.maintenance_milli}
        b={(r) => r.fuel_milli}
        describe={`Maintenance and fuel by month: ${units.money(maint)} maintenance and ${units.money(fuel)} fuel over twelve months`}
      />
    </InsightCard>
  );
}

/** The vehicle's pace, distance by month, when services fall due at that pace, and the year ahead. */
export function PaceAndForecast({
  pace, activity, due, forecast, units,
}: {
  pace: DrivingPace | null;
  activity: readonly MonthActivity[];
  due: readonly DueForecast[];
  forecast: SpendingForecast;
  units: Units;
}) {
  const { colors } = useTheme();
  const driven = activity.some((r) => (r.distance_km ?? 0) > 0);
  return (
    <InsightCard title="Your pace" aside={pace ? `Since ${formatISO(pace.since)}` : undefined}>
      {pace ? (
        <>
          <Text style={[styles.label, { color: colors.textMuted }]}>About a month</Text>
          <Text style={[styles.figure, figures, { color: colors.text }]}>{units.distance(Math.round(pace.km_per_month))}</Text>
          {driven && (
            <View style={{ marginTop: 10 }}>
              <MonthBars rows={activity} a={(r) => r.distance_km ?? 0} height={70} describe={`Distance driven each month, about ${units.distance(Math.round(pace.km_per_month))} a month`} />
            </View>
          )}
        </>
      ) : (
        <Text style={[styles.caption, { color: colors.textSecondary }]}>
          Log a few odometer readings or fill-ups over two weeks or more to see your pace and when services fall due at it
        </Text>
      )}

      {due.length > 0 && (
        <>
          <Text style={[styles.subhead, { color: colors.text }]}>Coming up</Text>
          {due.slice(0, 5).map((d) => (
            <View key={String(d.serviceTypeId)} style={styles.dueRow} accessible>
              <View style={{ flex: 1 }}>
                <Text style={[styles.body, { color: colors.text }]} numberOfLines={1}>{d.name}</Text>
                <Text style={[styles.caption, { color: colors.textSecondary }]}>
                  {d.by === "date" ? "By date" : d.status === "Overdue" || !pace ? "By distance" : "At your pace"}
                </Text>
              </View>
              <Text style={[styles.body, figures, { color: d.status === "Overdue" ? colors.danger : colors.text }]}>
                {d.status === "Overdue" ? "Now" : formatISO(d.date)}
              </Text>
            </View>
          ))}
        </>
      )}

      {(forecast.items.length > 0 || forecast.unpriced.length > 0) && (
        <>
          <Text style={[styles.subhead, { color: colors.text }]}>The next 12 months</Text>
          <Text style={[styles.label, { color: colors.textMuted }]}>Expected maintenance</Text>
          <Text style={[styles.figure, figures, { color: colors.text }]}>{units.money(forecast.total_milli)}</Text>
          {forecast.items.slice(0, 4).map((i) => (
            <View key={String(i.serviceTypeId)} style={styles.between}>
              <Text style={[styles.caption, { color: colors.textSecondary, flex: 1 }]} numberOfLines={1}>
                {i.name}{i.times > 1 ? ` × ${i.times}` : ""}
              </Text>
              <Text style={[styles.caption, figures, { color: colors.textSecondary }]}>{units.money(i.cents)}</Text>
            </View>
          ))}
          {forecast.unpriced.length > 0 && (
            <Text style={[styles.label, { color: colors.textMuted, marginTop: 6 }]}>
              Not counted, never paid for here: {forecast.unpriced.join(", ")}
            </Text>
          )}
        </>
      )}
    </InsightCard>
  );
}

/** Spending by part of the vehicle, and by garage and fuel station. */
export function WhereMoneyGoes({
  zones, garages, stations, units,
}: {
  zones: readonly ZoneSpend[];
  garages: readonly ShopSpend[];
  stations: readonly ShopSpend[];
  units: Units;
}) {
  const { colors } = useTheme();
  if (zones.length + garages.length + stations.length === 0) return null;
  const zoneTop = zones[0]?.total_milli ?? 1;
  const places = (title: string, list: readonly ShopSpend[], noun: [string, string]) =>
    list.length > 0 && (
      <>
        <Text style={[styles.subhead, { color: colors.text }]}>{title}</Text>
        {list.slice(0, 4).map((s) => (
          <View key={s.name} style={styles.between}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.body, { color: colors.text }]} numberOfLines={1}>{s.name}</Text>
              <Text style={[styles.label, { color: colors.textMuted }]}>{s.visits} {s.visits === 1 ? noun[0] : noun[1]}</Text>
            </View>
            <Text style={[styles.body, figures, { color: colors.text }]}>{units.money(s.total_milli)}</Text>
          </View>
        ))}
      </>
    );
  return (
    <InsightCard title="Where the money goes">
      {zones.length > 0 && (
        <>
          <Text style={[styles.label, { color: colors.textMuted }]}>By part of the vehicle</Text>
          {zones.map((z) => (
            <BarRow key={z.zone} label={z.label} value={units.money(z.total_milli)} share={z.total_milli / zoneTop} />
          ))}
        </>
      )}
      {places("Garages", garages, ["visit", "visits"])}
      {places("Fuel stations", stations, ["fill-up", "fill-ups"])}
    </InsightCard>
  );
}

/** Consumption over time and fuel spent month by month, in Stats → Fuel. (The price per litre is mostly the
 * one set in Settings, so its line said little; what a month of driving costs says more.) */
export function FuelTrends({ trend, activity, units }: { trend: FuelTrend; activity: readonly MonthActivity[]; units: Units }) {
  const consumption = useMemo(() => trend.consumption.map((c) => ({ date: c.date, value: units.consumptionValue(c.l_per_100km) })), [trend, units]);
  const fuel = activity.reduce((s, r) => s + r.fuel_milli, 0);
  const months = activity.filter((r) => r.fuel_milli > 0).length;
  if (consumption.length === 0 && fuel === 0) return null;
  return (
    <>
      {consumption.length > 0 && (
        <InsightCard title="Consumption" aside={units.consumptionLabel}>
          <TrendLine
            values={consumption}
            format={(v) => `${v.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`}
            describe={`Consumption at each full tank, from ${consumption[0].value.toFixed(1)} to ${consumption[consumption.length - 1].value.toFixed(1)} ${units.consumptionLabel}`}
          />
        </InsightCard>
      )}
      {fuel > 0 && (
        <InsightCard title="Fuel spent by month" aside={`${units.money(Math.round(fuel / months))} a month`}>
          <MonthBars rows={activity} a={(r) => r.fuel_milli} describe={`Fuel spent in the last 12 months, ${units.money(fuel)} in all`} />
        </InsightCard>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 12, borderWidth: 1, padding: 14, marginBottom: 12 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10, gap: 8 },
  title: { ...TEXT.heading, flexShrink: 1 },
  subhead: { ...TEXT.heading, marginTop: 16, marginBottom: 4 },
  figure: { ...TEXT.title },
  body: { ...TEXT.body },
  caption: { ...TEXT.caption },
  label: { ...TEXT.label },
  axis: { flexDirection: "row", marginTop: 4 },
  axisLabel: { ...TEXT.label, flex: 1, textAlign: "center" },
  ends: { flexDirection: "row", justifyContent: "space-between", marginTop: 6 },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 14, marginBottom: 10 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  swatch: { width: 10, height: 10, borderRadius: 2 },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, minHeight: 36 },
  dueRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48 },
  barRow: { marginTop: 10, gap: 4 },
  track: { height: 6, borderRadius: 3, overflow: "hidden" },
  fill: { height: 6, borderRadius: 3 },
});
