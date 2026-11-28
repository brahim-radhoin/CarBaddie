// The Stats view: the same figures as the phone's Stats tab, from core `summariseCosts`.
import { formatDaysAgo, formatISO, type CostSummary, type DrivingPace, type DueForecast, type MonthActivity, type ShopSpend, type SpendingForecast, type ZoneSpend } from "@carbaddie/core";
import { MonthByMonth, PaceAndForecast, WhereMoneyGoes } from "./Insights";
import { Tooltip as RechartsTooltip, ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid } from "recharts";
import { Gauge, Calendar, DollarSign, Activity } from "lucide-react";
import type { VehicleRead } from "../types";
import { useUnits } from "../hooks/useUnits";
import { YearInReview } from "./YearInReview";
import { RollingNumber } from "./RollingNumber";

interface VehicleStatisticsProps {
  vehicle: VehicleRead;
  summary: CostSummary;
  /** Month by month, pace and forecast, where the money goes (core insights.ts). */
  insights?: VehicleInsights | null;
}

export interface VehicleInsights {
  activity: MonthActivity[];
  pace: DrivingPace | null;
  due: DueForecast[];
  forecast: SpendingForecast;
  zones: ZoneSpend[];
  places: { garages: ShopSpend[]; stations: ShopSpend[] };
}

export function VehicleStatistics({ vehicle, summary, insights }: VehicleStatisticsProps) {
  const units = useUnits();
  const topTotal = summary.top_service_types[0]?.total_cents ?? 0;

  return (
    <div className="space-y-6">
      <YearInReview vehicle={vehicle} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="kpi-card">
          <div className="flex items-center justify-between text-muted-foreground text-xs">
            <span>Odometer</span>
            <Gauge className="h-3.5 w-3.5 opacity-60" />
          </div>
          <div className="mt-2">
            <RollingNumber text={units.distance(vehicle.current_mileage ?? 0)} className="font-mono text-xl font-semibold text-foreground tracking-tight" />
            <p className="text-sm text-foreground-secondary mt-0.5">
              {summary.distance_km != null ? `${units.distance(summary.distance_km)} since you got it` : "Starting odometer not set"}
            </p>
          </div>
        </div>

        <div className="kpi-card">
          <div className="flex items-center justify-between text-muted-foreground text-xs">
            <span>Total spent ({units.currencySymbol})</span>
            <DollarSign className="h-3.5 w-3.5 opacity-60" />
          </div>
          <div className="mt-2">
            <RollingNumber text={units.amount(summary.total_cents)} className="font-mono text-xl font-semibold text-foreground tracking-tight" />
            <p className="text-sm text-foreground-secondary mt-0.5 font-mono">
              {summary.cost_per_km_cents != null ? units.perThousand(summary.cost_per_km_cents) : `${units.money(summary.this_year_cents)} this year`}
            </p>
          </div>
        </div>

        <div className="kpi-card">
          <div className="flex items-center justify-between text-muted-foreground text-xs">
            <span>Service logs</span>
            <Activity className="h-3.5 w-3.5 opacity-60" />
          </div>
          <div className="mt-2">
            <div className="font-mono text-xl font-semibold text-foreground tracking-tight">{summary.log_count}</div>
            <p className="text-sm text-foreground-secondary mt-0.5 font-mono">{units.money(summary.average_cents)} on average</p>
          </div>
        </div>

        <div className="kpi-card">
          <div className="flex items-center justify-between text-muted-foreground text-xs">
            <span>Last service</span>
            <Calendar className="h-3.5 w-3.5 opacity-60" />
          </div>
          <div className="mt-2">
            <div className="font-mono text-base font-medium text-foreground truncate mt-1">
              {summary.days_since_last_service != null ? formatDaysAgo(summary.days_since_last_service) : "No services yet"}
            </div>
            <p className="text-sm text-foreground-secondary mt-0.5">
              {summary.last_service_date ? formatISO(summary.last_service_date) : "No service logs yet"}
            </p>
          </div>
        </div>
      </div>

      {summary.log_count > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-lg border border-border bg-card p-4">
            <div className="flex items-center justify-between pb-3 border-b border-border text-xs">
              <span className="font-medium text-foreground">Spent over time</span>
              <span className="font-mono text-muted-foreground text-xs">{units.money(summary.this_year_cents)} this year</span>
            </div>
            <div className="h-56 mt-4 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={summary.cumulative} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.15} vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 12 }}
                    tickFormatter={(d) => formatISO(String(d))}
                    tickLine={false}
                    axisLine={{ stroke: "var(--border)" }}
                  />
                  <YAxis tick={{ fontSize: 12 }} tickLine={false} axisLine={false} tickFormatter={(val) => units.money(Number(val))} />
                  <RechartsTooltip
                    contentStyle={{ backgroundColor: "var(--card)", borderColor: "var(--border)", fontSize: "12px", borderRadius: "6px" }}
                    labelFormatter={(d) => formatISO(String(d))}
                    formatter={(val) => [units.money(Number(val ?? 0)), "Total spent"]}
                  />
                  <Line
                    type="monotone"
                    dataKey="cumulative_cents"
                    stroke="var(--brand-accent)"
                    strokeWidth={1.5}
                    dot={{ r: 2.5, fill: "var(--brand-accent)" }}
                    activeDot={{ r: 4 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-card p-4">
            <div className="flex items-center justify-between pb-3 border-b border-border text-xs">
              <span className="font-medium text-foreground">Spent by service type</span>
              <span className="font-mono text-muted-foreground text-xs">Top {summary.top_service_types.length}</span>
            </div>
            {summary.top_service_types.length === 0 ? (
              <p className="mt-4 text-sm text-foreground-secondary">No costs recorded yet</p>
            ) : (
              <ul className="mt-4 space-y-3 text-xs">
                {summary.top_service_types.map((t) => (
                  <li key={t.service_type_id} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-foreground">{t.name}</span>
                      <span className="font-mono font-medium text-foreground">{units.money(t.total_cents)}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-secondary overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${(t.total_cents / topTotal) * 100}%`, backgroundColor: "var(--brand-accent)" }} />
                    </div>
                    <p className="text-muted-foreground">{t.log_count} {t.log_count === 1 ? "log" : "logs"}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
      {insights && (
        <>
          <MonthByMonth activity={insights.activity} units={units} />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <PaceAndForecast pace={insights.pace} activity={insights.activity} due={insights.due} forecast={insights.forecast} units={units} />
            <WhereMoneyGoes zones={insights.zones} garages={insights.places.garages} stations={insights.places.stations} units={units} />
          </div>
        </>
      )}
    </div>
  );
}
