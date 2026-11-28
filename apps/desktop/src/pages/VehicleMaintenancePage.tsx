import { useState, useMemo, useRef } from "react";
import { useParams, useNavigate, useOutletContext } from "react-router-dom";
import { VehicleDetailContext } from "./VehicleDetailPage";
import {
  useServiceTypeSummaries,
  useServiceTypes,
  useDeleteMaintenanceLog,
  useVisitsForVehicle,
  useDeleteServiceEvent,
} from "../api";
import { ActivityTimeline } from "../components/ActivityTimeline";
import { LogHistoryList } from "../components/LogHistoryList";
import { VehicleStatistics } from "../components/VehicleStatistics";
import { UpdateOdometerPopover } from "../components/UpdateOdometerPopover";
import { useUnits } from "../hooks/useUnits";
import {
  OVERVIEW_FILTERS,
  OVERVIEW_SORTS,
  STATUS_LABEL,
  formatDaysAgo,
  formatISO,
  overviewRows,
  summariseCosts,
  summariseStatuses,
  todayISO,
  type OverviewFilter,
  type OverviewSort, fuelTypeLabel, vehicleFuelType, drivingPace, forecastSpending, monthlyActivity, projectDueDates, spendingByPlace, spendingByZone } from "@carbaddie/core";
import { useUpcomingMaintenance } from "../hooks/useUpcomingMaintenance";
import { VehiclePartsPanel } from "../components/Garage";
import { FuelSection } from "../components/FuelSection";
import { RollingNumber } from "../components/RollingNumber";

// UI Components
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

// Icons
import { ChevronRight, Plus } from "lucide-react";
import { SegmentedControl } from "@/components/interior/segmented-control";
import { FilterChips } from "@/components/FilterChips";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { rowMotion } from "@/lib/motion";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function VehicleMaintenancePage() {
  const { vehicle } = useOutletContext<VehicleDetailContext>();
  const { vehicleId } = useParams<{ vehicleId: string }>();
  const navigate = useNavigate();

  const { data: serviceTypeSummaries = [], isLoading: isLoadingSummaries } = useServiceTypeSummaries(vehicleId);
  const { data: allServiceTypes = [], isLoading: isLoadingTypes } = useServiceTypes();
  const { data: visits = [], isLoading: isLoadingVisits } = useVisitsForVehicle(vehicleId);
  const deleteLogMutation = useDeleteMaintenanceLog();
  const deleteVisitMutation = useDeleteServiceEvent();
  const units = useUnits();
  const reduceMotion = useReducedMotion();

  const [activeTab, setActiveTab] = useState<"dashboard" | "statistics" | "fuel" | "calendar">("dashboard");
  const [filter, setFilter] = useState<OverviewFilter>("done");
  const [sort, setSort] = useState<OverviewSort>("due");
  const [dateFilter, setDateFilter] = useState<string | null>(null);
  const historySectionRef = useRef<HTMLDivElement>(null);
  const serviceListRef = useRef<HTMLDivElement>(null);

  const isLoading = isLoadingSummaries || isLoadingVisits;

  // The same figures as the phone (core summariseCosts).
  const costs = useMemo(() => summariseCosts(vehicle, todayISO()), [vehicle]);

  // Overdue services, from the shared due-date engine
  const upcomingItems = useUpcomingMaintenance({
    vehicle,
    serviceTypeSummaries,
    allServiceTypes,
    distanceUnit: units.unit,
  });
  const overdueCount = upcomingItems.filter((item) => item.status === "Overdue").length;
  // Insights for the Stats view (core insights.ts), as on the phone.
  const insights = useMemo(() => {
    const today = todayISO();
    const pace = drivingPace(vehicle, today);
    const due = projectDueDates(upcomingItems, pace, today);
    return {
      activity: monthlyActivity(vehicle, today),
      pace,
      due,
      forecast: forecastSpending(vehicle, allServiceTypes, due, pace, today),
      zones: spendingByZone(vehicle),
      places: spendingByPlace(visits, vehicle.fuel_entries),
    };
  }, [vehicle, upcomingItems, allServiceTypes, visits]);
  const dueSoonCount = upcomingItems.filter((item) => item.status === "Upcoming").length;
  // Due items and every service type in one list, filtered and sorted as on the phone (core overviewRows).
  const rows = useMemo(() => overviewRows(upcomingItems, serviceTypeSummaries, filter, sort), [upcomingItems, serviceTypeSummaries, filter, sort]);

  const handleDeleteLog = async (logId: string) => {
    if (!vehicleId) return;
    await deleteLogMutation.mutateAsync({ logId, vehicleId });
  };

  const handleDeleteVisit = async (visitId: string) => {
    if (!vehicleId) return;
    await deleteVisitMutation.mutateAsync({ visitId, vehicleId });
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-24 rounded-lg" />
          ))}
        </div>
        <Skeleton className="h-64 rounded-lg" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* View Switcher Controls */}
      <div className="flex items-center justify-between pb-1">
        <SegmentedControl
          label="View mode"
          options={[
            { value: "dashboard", label: "Overview" },
            { value: "statistics", label: "Stats" },
            { value: "fuel", label: "Fuel" },
            { value: "calendar", label: "Activity" },
          ]}
          value={activeTab}
          onValueChange={(val) => setActiveTab(val as "dashboard" | "statistics" | "fuel" | "calendar")}
        />
        <div className="hidden sm:block text-xs text-muted-foreground tabular-nums">
          {fuelTypeLabel(vehicleFuelType(vehicle))} · {vehicle.vin ? `VIN ${vehicle.vin}` : "No VIN recorded"}
        </div>
      </div>

      {/* The tab's content fades in, like the phone's (not under reduce motion) */}
      <motion.div
        key={activeTab}
        initial={reduceMotion ? false : { opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      >
      {/* DASHBOARD OVERVIEW */}
      {activeTab === "dashboard" && (
        <div className="space-y-6">
          {/* The outline: which part of the vehicle is due, tap a part for its services */}
          <VehiclePartsPanel vehicle={vehicle} />

          {/* Telemetry Metric Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Odometer */}
            <div className="kpi-card">
              <div className="flex items-center justify-between -my-1">
                <span className="text-xs font-medium text-muted-foreground">
                  Odometer
                </span>
                <UpdateOdometerPopover vehicleId={vehicle.id} currentMileage={vehicle.current_mileage} />
              </div>
              <div className="mt-2">
                <div className="font-mono text-xl font-semibold text-foreground tracking-tight">
                  <RollingNumber text={units.toDisplay(vehicle.current_mileage ?? 0).toLocaleString()} />
                  <span className="text-xs font-normal text-muted-foreground ml-1">{units.unit}</span>
                </div>
                <p className="text-sm text-foreground-secondary mt-0.5">
                  Started at {units.distance(vehicle.initial_mileage ?? 0)}
                </p>
              </div>
            </div>

            {/* Total Maintenance */}
            <div className="kpi-card">
              <span className="text-xs font-medium text-muted-foreground">
                Total spent
              </span>
              <div className="mt-2">
                <RollingNumber text={units.money(costs.total_milli)} className="font-mono text-xl font-semibold text-foreground tracking-tight" />
                <p className="text-sm text-foreground-secondary mt-0.5 font-mono">
                  {units.money(costs.this_year_milli)} this year
                </p>
              </div>
            </div>

            {/* Service Cadence */}
            <div className="kpi-card">
              <span className="text-xs font-medium text-muted-foreground">
                Last service
              </span>
              <div className="mt-2">
                <div className="font-mono text-base font-medium text-foreground truncate">
                  {costs.days_since_last_service != null
                    ? formatDaysAgo(costs.days_since_last_service)
                    : "No services yet"}
                </div>
                <p className="text-sm text-foreground-secondary mt-0.5 font-mono truncate">
                  {costs.last_service_date ? formatISO(costs.last_service_date) : "No service logs yet"}
                </p>
              </div>
            </div>

            {/* Status: the same summary line and dot as the phone; opens the Due list below */}
            <button
              type="button"
              className="kpi-card text-left hover:bg-accent/20 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground"
              onClick={() => {
                setFilter("due");
                serviceListRef.current?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
              }}
              aria-label={`${summariseStatuses(upcomingItems)}. Show what is due`}
            >
              <span className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                Status
                <ChevronRight className="h-3.5 w-3.5 opacity-60" />
              </span>
              <div className="mt-2">
                {isLoading || isLoadingTypes ? (
                  <Skeleton className="h-5 w-32" />
                ) : (
                  <div className="flex items-center gap-2">
                    <span className={`status-dot ${overdueCount > 0 ? "bg-destructive" : dueSoonCount > 0 ? "bg-warn" : "bg-ok"}`} />
                    <span className="text-base font-medium text-foreground">{summariseStatuses(upcomingItems)}</span>
                  </div>
                )}
                <p className="text-sm text-foreground-secondary mt-1.5">
                  {serviceTypeSummaries.length} service types logged
                </p>
              </div>
            </button>
          </div>

          {/* Service types: what is due first, then the rest, with filters and a sort (same as the phone) */}
          <div ref={serviceListRef} className="space-y-3 scroll-mt-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-border">
              <h2 className="text-lg font-semibold text-foreground">Service types</h2>
              <div className="flex flex-wrap items-center gap-2">
                <FilterChips
                  label="Show"
                  options={OVERVIEW_FILTERS.map((f) => ({ value: f.id, label: f.label }))}
                  value={filter}
                  onChange={(v) => setFilter(v)}
                />
                <Select value={sort} onValueChange={(v) => setSort(v as OverviewSort)}>
                  <SelectTrigger className="h-8 w-36 text-xs" aria-label="Sort by">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {OVERVIEW_SORTS.map((o) => (
                      <SelectItem key={o.id} value={o.id} className="text-xs">{o.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {rows.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                {filter === "due" ? "Nothing is due" : filter === "done" ? "No service logs yet" : "Nothing to show"}
              </div>
            ) : (
              <ul className="relative divide-y divide-border rounded-lg border border-border bg-card overflow-hidden">
                <AnimatePresence initial={false} mode="popLayout">
                  {rows.map((row) => {
                    const due = row.status === "Overdue" || row.status === "Upcoming";
                    const dot = row.status === "Overdue" ? "bg-destructive" : row.status === "Upcoming" ? "bg-warn" : row.status === "OK" ? "bg-ok" : "bg-muted-foreground/40";
                    return (
                      <motion.li
                        key={row.serviceTypeId}
                        {...rowMotion}
                        className="flex items-center gap-3 px-4 py-3 hover:bg-accent/20 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground"
                        role="button"
                        tabIndex={0}
                        onClick={() => navigate(`/vehicles/${vehicle.id}/history/${row.serviceTypeId}`)}
                        onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) navigate(`/vehicles/${vehicle.id}/history/${row.serviceTypeId}`); }}
                      >
                        <span className={`status-dot ${dot}`} />
                        <div className="min-w-0 flex-1">
                          {/* Name, then what it means, then the details on one line: read top to bottom, left to right (as on the phone) */}
                          <p className="truncate text-lg font-semibold text-foreground">{row.name}</p>
                          {row.status !== "NeverDone" && row.status !== "NoInterval" && <p className="text-sm text-foreground-secondary">{row.message}</p>}
                          {row.logCount > 0 && (
                            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                              {[
                                row.lastDate ? `Last ${formatISO(row.lastDate)}${row.lastMileage != null ? ` at ${units.distance(row.lastMileage)}` : ""}` : null,
                                `${row.logCount} ${row.logCount === 1 ? "log" : "logs"}`,
                                units.money(row.totalMilli),
                              ].filter(Boolean).join(" · ")}
                            </p>
                          )}
                        </div>
                        <span className={row.status === "Overdue" ? "status-overdue" : row.status === "Upcoming" ? "status-upcoming" : "text-xs text-muted-foreground"}>
                          {STATUS_LABEL[row.status]}
                        </span>
                        {due ? (
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 px-3 text-xs"
                            onClick={(e) => { e.stopPropagation(); navigate(`/vehicles/${vehicle.id}/add-log?service_type_id=${encodeURIComponent(row.serviceTypeId)}`); }}
                          >
                            Log this service
                          </Button>
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 text-muted-foreground opacity-60" />
                        )}
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            )}
          </div>

          {/* Recent History Table */}
          <div ref={historySectionRef} className="space-y-3 pt-2">
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <h2 className="text-lg font-semibold text-foreground">History</h2>
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs px-2.5 gap-1"
                onClick={() => navigate(`/vehicles/${vehicle.id}/add-log`)}
              >
                <Plus className="h-3 w-3" />
                Add visit
              </Button>
            </div>

            <LogHistoryList
              visits={visits}
              vehicleName={`${vehicle.make} ${vehicle.model}`}
              isLoading={isLoading}
              onDeleteLog={handleDeleteLog}
              onDeleteVisit={handleDeleteVisit}
              vehicleId={String(vehicle.id)}
              externalDateFilter={dateFilter}
              onClearExternalDateFilter={() => setDateFilter(null)}
            />
          </div>
        </div>
      )}

      {/* STATISTICS TAB */}
      {activeTab === "statistics" && <VehicleStatistics vehicle={vehicle} summary={costs} insights={insights} />}

      {/* FUEL TAB */}
      {activeTab === "fuel" && <FuelSection vehicle={vehicle} />}

      {/* CALENDAR / ACTIVITY TAB */}
      {activeTab === "calendar" && (
        <div className="space-y-4">
          <div className="rounded-lg border border-border bg-card p-4">
            <ActivityTimeline visits={visits} onSelectDate={(date) => setDateFilter(date)} />
          </div>
        </div>
      )}
      </motion.div>
    </div>
  );
}
