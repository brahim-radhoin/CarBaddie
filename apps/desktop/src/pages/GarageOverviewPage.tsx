// The garage overview, as on the phone (apps/mobile/app/garage-overview.tsx): every vehicle together.
// This year's spending (all and by vehicle), month by month for the whole garage, cost per 1,000 km, and one
// list of what is coming up across them at each vehicle's own pace. Figures from core insights.ts.
import { useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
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
import { useServiceTypes, useVehicles } from "../api";
import { useUnits } from "../hooks/useUnits";
import { BarRow, InsightPanel, MonthByMonth } from "../components/Insights";
import { Skeleton } from "@/components/ui/skeleton";

export function GarageOverviewPage() {
  const navigate = useNavigate();
  const units = useUnits();
  const { data: vehicles, isLoading } = useVehicles();
  const { data: types = [] } = useServiceTypes();

  const view = useMemo(() => {
    if (!vehicles) return null;
    const today = todayISO();
    const garage = summariseGarage(vehicles, today);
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

  if (isLoading || !view) return <Skeleton className="h-96 max-w-6xl rounded-xl" />;
  const { garage, months, timeline } = view;
  const maint = garage.vehicles.reduce((s, v) => s + v.year_maintenance_milli, 0);
  const fuel = garage.vehicles.reduce((s, v) => s + v.year_fuel_milli, 0);
  const top = Math.max(1, ...garage.vehicles.map((v) => v.year_maintenance_milli + v.year_fuel_milli));
  const year = todayISO().slice(0, 4);

  return (
    <div className="max-w-6xl space-y-6">
      <div className="border-b border-border pb-4">
        <Link to="/vehicles" className="mb-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <ChevronLeft className="h-3.5 w-3.5" />
          Vehicles
        </Link>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">Garage overview</h1>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <InsightPanel title={`This year (${year})`}>
          <p className="text-xs font-medium text-muted-foreground">All vehicles</p>
          <p className="text-xl font-semibold text-foreground tabular-nums">{units.money(garage.year_total_milli)}</p>
          <p className="text-sm text-foreground-secondary tabular-nums">Maintenance {units.money(maint)} · Fuel {units.money(fuel)}</p>
        </InsightPanel>
        <div className="lg:col-span-2">
          <MonthByMonth activity={months} units={units} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {garage.vehicles.length > 0 && (
          <InsightPanel title="By vehicle" aside="This year">
            <div className="space-y-3">
              {garage.vehicles.map((v) => (
                <button key={String(v.id)} type="button" onClick={() => navigate(`/vehicles/${v.id}`)} className="block w-full rounded-md text-left hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <BarRow
                    label={v.name}
                    value={units.money(v.year_maintenance_milli + v.year_fuel_milli)}
                    share={(v.year_maintenance_milli + v.year_fuel_milli) / top}
                    detail={v.cost_per_km_milli != null ? units.perThousand(v.cost_per_km_milli) : "Starting odometer not set"}
                  />
                </button>
              ))}
            </div>
          </InsightPanel>
        )}

        <InsightPanel title="Coming up">
          {timeline.length === 0 ? (
            <p className="text-sm text-foreground-secondary">Nothing is due yet</p>
          ) : (
            <ul className="divide-y divide-border/60">
              {timeline.map((d) => (
                <li key={`${d.vehicleId}-${d.serviceTypeId}`}>
                  <button type="button" onClick={() => navigate(`/vehicles/${d.vehicleId}`)} className="flex w-full items-center gap-3 py-2 text-left hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs text-muted-foreground">{d.vehicle}</p>
                      <p className="truncate text-base text-foreground">{d.name}</p>
                    </div>
                    <span className={`text-base tabular-nums ${d.status === "Overdue" ? "text-destructive" : "text-foreground"}`}>
                      {d.status === "Overdue" ? "Now" : formatISO(d.date)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </InsightPanel>
      </div>
    </div>
  );
}
