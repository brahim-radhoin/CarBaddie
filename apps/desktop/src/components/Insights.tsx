// Insights on the desktop: the same figures and cards as the phone (apps/mobile/components/Insights.tsx),
// from core insights.ts, drawn with recharts. Charts use the accent only: the main series in the accent,
// a second one in the accent at lower strength. Sentence case, labels above values, the five text styles.
import type { ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  formatISO,
  type DrivingPace,
  type DueForecast,
  type FuelTrend,
  type MonthActivity,
  type ShopSpend,
  type SpendingForecast,
  type YearSpend,
  type ZoneSpend,
} from "@carbaddie/core";
import type { useUnits } from "../hooks/useUnits";

type Units = ReturnType<typeof useUnits>;

const tooltipStyle = { backgroundColor: "var(--card)", borderColor: "var(--border)", fontSize: "12px", borderRadius: "6px" };

export function InsightPanel({ title, aside, children, className }: { title: string; aside?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border border-border bg-card p-4 ${className ?? ""}`}>
      <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
        <h3 className="text-lg font-semibold text-foreground">{title}</h3>
        {aside && <span className="text-xs text-muted-foreground tabular-nums">{aside}</span>}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function BarRow({ label, value, share, detail }: { label: string; value: string; share: number; detail?: string }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-base text-foreground">{label}</span>
        <span className="text-base text-foreground tabular-nums">{value}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
        <div className="h-full rounded-full" style={{ width: `${Math.max(2, share * 100)}%`, backgroundColor: "var(--brand-accent)" }} />
      </div>
      {detail && <p className="text-xs text-muted-foreground">{detail}</p>}
    </div>
  );
}

/** Maintenance spent each year, newest first (core spendingByYear), as on the phone. */
export function SpentByYear({ years, units }: { years: readonly YearSpend[]; units: Units }) {
  if (years.length === 0) return null;
  const top = Math.max(1, ...years.map((y) => y.total_milli));
  const average = Math.round(years.reduce((s, y) => s + y.total_milli, 0) / years.length);
  return (
    <InsightPanel title="Spent by year" aside={`${units.money(average)} a year on average`}>
      <div className="space-y-3">
        {years.map((y) => (
          <BarRow key={y.year} label={String(y.year)} value={units.money(y.total_milli)} share={y.total_milli / top} detail={`${y.log_count} ${y.log_count === 1 ? "log" : "logs"}`} />
        ))}
      </div>
    </InsightPanel>
  );
}

function Legend({ items }: { items: { label: string; strength: number }[] }) {
  return (
    <div className="mb-3 flex flex-wrap gap-4">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5 text-xs text-foreground-secondary">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: "var(--brand-accent)", opacity: i.strength }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

/** Maintenance and fuel, month by month, for the last twelve months. */
export function MonthByMonth({ activity, units }: { activity: readonly MonthActivity[]; units: Units }) {
  const maint = activity.reduce((s, r) => s + r.maintenance_milli, 0);
  const fuel = activity.reduce((s, r) => s + r.fuel_milli, 0);
  if (maint + fuel === 0) return null;
  return (
    <InsightPanel title="Month by month" aside={`${units.money(maint + fuel)} in 12 months`}>
      <Legend items={[{ label: `Maintenance ${units.money(maint)}`, strength: 1 }, { label: `Fuel ${units.money(fuel)}`, strength: 0.4 }]} />
      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={[...activity]} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.15} vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 12 }} tickLine={false} axisLine={{ stroke: "var(--border)" }} />
            <YAxis tick={{ fontSize: 12 }} tickLine={false} axisLine={false} tickFormatter={(v) => units.money(Number(v))} width={84} />
            <Tooltip
              contentStyle={tooltipStyle}
              cursor={{ fill: "var(--secondary)", opacity: 0.4 }}
              formatter={(v, name) => [units.money(Number(v ?? 0)), name === "maintenance_milli" ? "Maintenance" : "Fuel"]}
            />
            <Bar dataKey="maintenance_milli" stackId="a" fill="var(--brand-accent)" radius={[0, 0, 0, 0]} />
            <Bar dataKey="fuel_milli" stackId="a" fill="var(--brand-accent)" fillOpacity={0.4} radius={[2, 2, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </InsightPanel>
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
  const driven = activity.some((r) => (r.distance_km ?? 0) > 0);
  return (
    <InsightPanel title="Your pace" aside={pace ? `Since ${formatISO(pace.since)}` : undefined}>
      {pace ? (
        <>
          <p className="text-xs font-medium text-muted-foreground">About a month</p>
          <p className="text-xl font-semibold text-foreground tabular-nums">{units.distance(Math.round(pace.km_per_month))}</p>
          {driven && (
            <div className="mt-3 h-24 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={activity.map((r) => ({ label: r.label, km: r.distance_km ?? 0 }))} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} tickLine={false} axisLine={{ stroke: "var(--border)" }} />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "var(--secondary)", opacity: 0.4 }} formatter={(v) => [units.distance(Number(v ?? 0)), "Driven"]} />
                  <Bar dataKey="km" fill="var(--brand-accent)" radius={[2, 2, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </>
      ) : (
        <p className="text-sm text-foreground-secondary">
          Log a few odometer readings or fill-ups over two weeks or more to see your pace and when services fall due at it
        </p>
      )}

      {due.length > 0 && (
        <>
          <h4 className="mt-5 mb-1 text-lg font-semibold text-foreground">Coming up</h4>
          <ul className="divide-y divide-border/60">
            {due.slice(0, 5).map((d) => (
              <li key={String(d.serviceTypeId)} className="flex items-center gap-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base text-foreground">{d.name}</p>
                  <p className="text-sm text-foreground-secondary">
                    {d.by === "date" ? "By date" : d.status === "Overdue" || !pace ? "By distance" : "At your pace"}
                  </p>
                </div>
                <span className={`text-base tabular-nums ${d.status === "Overdue" ? "text-destructive" : "text-foreground"}`}>
                  {d.status === "Overdue" ? "Now" : formatISO(d.date)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {(forecast.items.length > 0 || forecast.unpriced.length > 0) && (
        <>
          <h4 className="mt-5 mb-1 text-lg font-semibold text-foreground">The next 12 months</h4>
          <p className="text-xs font-medium text-muted-foreground">Expected maintenance</p>
          <p className="text-xl font-semibold text-foreground tabular-nums">{units.money(forecast.total_milli)}</p>
          <ul className="mt-1 space-y-0.5">
            {forecast.items.slice(0, 4).map((i) => (
              <li key={String(i.serviceTypeId)} className="flex justify-between gap-3 text-sm text-foreground-secondary">
                <span className="truncate">{i.name}{i.times > 1 ? ` × ${i.times}` : ""}</span>
                <span className="tabular-nums">{units.money(i.cents)}</span>
              </li>
            ))}
          </ul>
          {forecast.unpriced.length > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">Not counted, never paid for here: {forecast.unpriced.join(", ")}</p>
          )}
        </>
      )}
    </InsightPanel>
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
  if (zones.length + garages.length + stations.length === 0) return null;
  const top = zones[0]?.total_milli ?? 1;
  const places = (title: string, list: readonly ShopSpend[], noun: [string, string]) =>
    list.length > 0 && (
      <>
        <h4 className="mt-5 mb-1 text-lg font-semibold text-foreground">{title}</h4>
        <ul className="divide-y divide-border/60">
          {list.slice(0, 4).map((s) => (
            <li key={s.name} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-base text-foreground">{s.name}</p>
                <p className="text-xs text-muted-foreground">{s.visits} {s.visits === 1 ? noun[0] : noun[1]}</p>
              </div>
              <span className="text-base text-foreground tabular-nums">{units.money(s.total_milli)}</span>
            </li>
          ))}
        </ul>
      </>
    );
  return (
    <InsightPanel title="Where the money goes">
      {zones.length > 0 && (
        <>
          <p className="mb-2 text-xs font-medium text-muted-foreground">By part of the vehicle</p>
          <div className="space-y-3">
            {zones.map((z) => <BarRow key={z.zone} label={z.label} value={units.money(z.total_milli)} share={z.total_milli / top} />)}
          </div>
        </>
      )}
      {places("Garages", garages, ["visit", "visits"])}
      {places("Fuel stations", stations, ["fill-up", "fill-ups"])}
    </InsightPanel>
  );
}

function TrendChart({ data, format, name }: { data: { date: string; value: number }[]; format: (v: number) => string; name: string }) {
  return (
    <div className="h-48 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" opacity={0.15} vertical={false} />
          <XAxis dataKey="date" tick={{ fontSize: 12 }} tickFormatter={(d) => formatISO(String(d))} tickLine={false} axisLine={{ stroke: "var(--border)" }} />
          <YAxis tick={{ fontSize: 12 }} tickLine={false} axisLine={false} domain={["auto", "auto"]} tickFormatter={(v) => format(Number(v))} width={64} />
          <Tooltip contentStyle={tooltipStyle} labelFormatter={(d) => formatISO(String(d))} formatter={(v) => [format(Number(v ?? 0)), name]} />
          <Line type="monotone" dataKey="value" stroke="var(--brand-accent)" strokeWidth={1.5} dot={{ r: 2.5, fill: "var(--brand-accent)" }} activeDot={{ r: 4 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Consumption over time and fuel spent month by month, on the Fuel tab (as on the phone). */
export function FuelTrends({ trend, activity, units }: { trend: FuelTrend; activity: readonly MonthActivity[]; units: Units }) {
  const consumption = trend.consumption.map((c) => ({ date: c.date, value: units.consumptionValue(c.l_per_100km) }));
  const fuel = activity.reduce((s, r) => s + r.fuel_milli, 0);
  const months = activity.filter((r) => r.fuel_milli > 0).length;
  if (consumption.length === 0 && fuel === 0) return null;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {consumption.length > 0 && (
        <InsightPanel title="Consumption" aside={units.consumptionLabel}>
          <TrendChart data={consumption} name={units.consumptionLabel} format={(v) => v.toLocaleString(undefined, { maximumFractionDigits: 1 })} />
        </InsightPanel>
      )}
      {fuel > 0 && (
        <InsightPanel title="Fuel spent by month" aside={`${units.money(Math.round(fuel / months))} a month`}>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={[...activity]} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.15} vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} tickLine={false} axisLine={{ stroke: "var(--border)" }} />
                <YAxis tick={{ fontSize: 12 }} tickLine={false} axisLine={false} tickFormatter={(v) => units.money(Number(v))} width={84} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "var(--secondary)", opacity: 0.4 }} formatter={(v) => [units.money(Number(v ?? 0)), "Fuel"]} />
                <Bar dataKey="fuel_milli" fill="var(--brand-accent)" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </InsightPanel>
      )}
    </div>
  );
}
