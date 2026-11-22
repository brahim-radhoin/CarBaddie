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
import { STATUS_LABEL, formatDaysAgo, formatISO, summariseCosts, summariseStatuses, todayISO } from "@carbaddie/core";
import { useUpcomingMaintenance } from "../hooks/useUpcomingMaintenance";
import { VehiclePartsPanel } from "../components/Garage";
import { FuelSection } from "../components/FuelSection";

// UI Components
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

// Icons
import { ChevronRight, Plus } from "lucide-react";
import { SegmentedControl } from "@/components/interior/segmented-control";
import { motion, useReducedMotion } from "motion/react";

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
  const [dateFilter, setDateFilter] = useState<string | null>(null);
  const historySectionRef = useRef<HTMLDivElement>(null);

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
  const dueSoonCount = upcomingItems.filter((item) => item.status === "Upcoming").length;
  const dueItems = upcomingItems.filter((item) => item.status === "Overdue" || item.status === "Upcoming");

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
            { value: "statistics", label: "Costs" },
            { value: "fuel", label: "Fuel" },
            { value: "calendar", label: "Activity" },
          ]}
          value={activeTab}
          onValueChange={(val) => setActiveTab(val as "dashboard" | "statistics" | "fuel" | "calendar")}
        />
        <div className="hidden sm:block text-xs font-mono text-muted-foreground">
          {vehicle.vin ? `VIN ${vehicle.vin}` : "No VIN recorded"}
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
                <div className="font-mono text-xl font-medium text-foreground tracking-tight">
                  {units.toDisplay(vehicle.current_mileage ?? 0).toLocaleString()}
                  <span className="text-xs font-normal text-muted-foreground ml-1">{units.unit}</span>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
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
                <div className="font-mono text-xl font-medium text-foreground tracking-tight">
                  {units.money(costs.total_cents)}
                </div>
                <p className="text-xs text-muted-foreground mt-0.5 font-mono">
                  {units.money(costs.this_year_cents)} this year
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
                <p className="text-xs text-muted-foreground mt-0.5 font-mono truncate">
                  {costs.last_service_date ? formatISO(costs.last_service_date) : "No service logs yet"}
                </p>
              </div>
            </div>

            {/* Status: the same summary line and dot as the phone */}
            <div className="kpi-card">
              <span className="text-xs font-medium text-muted-foreground">Status</span>
              <div className="mt-2">
                {isLoading || isLoadingTypes ? (
                  <Skeleton className="h-5 w-32" />
                ) : (
                  <div className="flex items-center gap-2">
                    <span className={`status-dot ${overdueCount > 0 ? "bg-destructive" : dueSoonCount > 0 ? "bg-warn" : "bg-ok"}`} />
                    <span className="text-sm font-medium text-foreground">{summariseStatuses(upcomingItems)}</span>
                  </div>
                )}
                <p className="text-xs text-muted-foreground mt-1.5">
                  {serviceTypeSummaries.length} service types logged
                </p>
              </div>
            </div>
          </div>

          {/* What is due comes first: it is why the app exists */}
          {dueItems.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-border">
                <h2 className="text-sm font-medium text-foreground">Due</h2>
                <span className="text-xs font-mono text-muted-foreground">{dueItems.length} items</span>
              </div>
              <ul className="divide-y divide-border rounded-lg border border-border bg-card">
                {dueItems.map((item) => (
                  <li key={item.serviceTypeId} className="flex items-center gap-3 px-4 py-3">
                    <span className={`status-dot ${item.status === "Overdue" ? "bg-destructive" : "bg-warn"}`} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">{item.serviceTypeName}</p>
                      <p className="text-xs text-muted-foreground">{item.message}</p>
                    </div>
                    <span className={item.status === "Overdue" ? "status-overdue" : "status-upcoming"}>
                      {STATUS_LABEL[item.status]}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 px-3 text-xs"
                      onClick={() => navigate(`/vehicles/${vehicle.id}/add-log?service_type_id=${encodeURIComponent(item.serviceTypeId)}`)}
                    >
                      Log this service
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Service Intervals Grid */}
          <div className="space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <h2 className="text-sm font-medium text-foreground">Service types</h2>
              <span className="text-xs font-mono text-muted-foreground">
                {serviceTypeSummaries.length} items
              </span>
            </div>

            {serviceTypeSummaries.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                No service logs yet
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {serviceTypeSummaries.map((summary) => (
                  <div
                    key={summary.service_type_id}
                    onClick={() => navigate(`/vehicles/${vehicle.id}/history/${summary.service_type_id}`)}
                    role="button"
                    tabIndex={0}
                    className="rounded-lg border border-border bg-card p-3.5 hover:border-foreground/20 hover:bg-accent/20 cursor-pointer transition-colors focus-visible:ring-1 focus-visible:ring-foreground focus-visible:outline-none flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-medium text-foreground truncate">
                          {summary.service_type_name}
                        </span>
                        <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-secondary text-muted-foreground flex-shrink-0">
                          {summary.log_count} {summary.log_count === 1 ? "log" : "logs"}
                        </span>
                      </div>

                      <div className="mt-3 text-xs text-muted-foreground space-y-1">
                        {summary.last_log_date ? (
                          <>
                            <div className="flex items-center justify-between font-mono">
                              <span>Last:</span>
                              <span className="text-foreground">{formatISO(summary.last_log_date)}</span>
                            </div>
                            <div className="flex items-center justify-between font-mono">
                              <span>Mileage:</span>
                              <span className="text-foreground">{summary.last_log_mileage != null ? units.distance(summary.last_log_mileage) : "—"}</span>
                            </div>
                          </>
                        ) : (
                          <div className="text-muted-foreground/60">No entries logged</div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between mt-3 pt-2 border-t border-border/40 text-xs text-muted-foreground">
                      <span>History</span>
                      <ChevronRight className="h-3 w-3 opacity-60" />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent History Table */}
          <div ref={historySectionRef} className="space-y-3 pt-2">
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <h2 className="text-sm font-medium text-foreground">History</h2>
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
      {activeTab === "statistics" && <VehicleStatistics vehicle={vehicle} summary={costs} />}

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
