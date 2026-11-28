import { formatDistance } from "../units.ts";
import { serviceTypesForVehicle } from "../vehicles/kinds.ts";
import type { DistanceUnit, Id, UpcomingMaintenanceItemData } from "../types";

/** A service becomes "Upcoming" this many days before its due date. */
export const UPCOMING_THRESHOLD_DAYS = 30;
/** A service becomes "Upcoming" this many km before its due mileage. */
export const UPCOMING_THRESHOLD_KM = 1000;

const MS_PER_DAY = 1000 * 60 * 60 * 24;

const STATUS_PRIORITY: Record<UpcomingMaintenanceItemData["status"], number> = {
  Overdue: 0,
  Upcoming: 1,
  NeverDone: 2,
  OK: 3,
  NoInterval: 4,
};

/** Parses a "YYYY-MM-DD" date as local midnight (not UTC midnight). */
function parseLocalDate(value: string): Date {
  return new Date(`${value}T00:00:00`);
}

function formatDate(date: Date): string {
  if (isNaN(date.getTime())) return "N/A";
  return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

// The engine only needs these fields; it is generic over the id type so callers can pass
// structurally compatible data.
interface EngineVehicle<TId> {
  initial_mileage?: number | null;
  acquisition_date?: string | null;
  /** With the make, says which kind of vehicle it is, and so which service types are for it (vehicles/kinds.ts). */
  body_type?: string | null;
  make?: string | null;
  maintenance_logs?: { mileage: number; service_type_id?: TId | null }[];
  /** Mileages noted between services. */
  odometer_readings?: { mileage: number }[];
  /** The odometer at each fill-up. */
  fuel_entries?: { mileage: number }[];
  interval_overrides?: {
    service_type_id: TId;
    override_interval_km?: number | null;
    override_interval_days?: number | null;
  }[];
}

interface EngineServiceType<TId> {
  id: TId;
  name: string;
  slug?: string | null;
  vehicle_kinds?: string | null;
  recommended_interval_km?: number | null;
  recommended_interval_days?: number | null;
  resets?: TId[];
}

interface EngineServiceTypeSummary<TId> {
  service_type_id: TId;
  last_log_date?: string | null;
  last_log_mileage?: number | null;
}

export interface ComputeUpcomingMaintenanceInput<TId extends string | number = Id> {
  vehicle: EngineVehicle<TId> | null | undefined;
  serviceTypeSummaries: EngineServiceTypeSummary<TId>[];
  allServiceTypes: EngineServiceType<TId>[];
  /** The day to compute against. Defaults to now; tests pass a fixed date. */
  today?: Date;
  /** Unit for distances in messages (computation is always in km). Default km. */
  distanceUnit?: DistanceUnit;
}

/**
 * Works out, for every service type with an interval, whether it is overdue, coming up,
 * never done or fine for this vehicle. Results are sorted Overdue → Upcoming → NeverDone → OK.
 *
 * - The interval is the vehicle's override if set, otherwise the service type's recommendation.
 * - A service counts as performed when it was logged itself or when a service type that
 *   `resets` it was logged; the most recent date and highest mileage win.
 * - Current mileage is the highest known: any log, odometer reading or fill-up, or the vehicle's
 *   initial mileage (0 if none is known).
 * - Never-performed services are measured from the acquisition date / initial mileage.
 */
export function computeUpcomingMaintenance<TId extends string | number = Id>({
  vehicle,
  serviceTypeSummaries,
  allServiceTypes,
  today: todayInput,
  distanceUnit = "km",
}: ComputeUpcomingMaintenanceInput<TId>): UpcomingMaintenanceItemData<TId>[] {
  const dist = (km: number) => formatDistance(km, distanceUnit);
  // "1,456 days" (separators, as distances have), "1 day".
  const days = (n: number) => `${n.toLocaleString()} ${n === 1 ? "day" : "days"}`;
  if (!vehicle || !allServiceTypes.length) {
    return [];
  }

  const currentMileage = Math.max(
    vehicle.initial_mileage ?? 0,
    ...(vehicle.maintenance_logs ?? []).map((l) => l.mileage),
    ...(vehicle.odometer_readings ?? []).map((r) => r.mileage),
    ...(vehicle.fuel_entries ?? []).map((f) => f.mileage),
  );
  const vehicleIntervalOverrides = vehicle.interval_overrides ?? [];

  const today = new Date(todayInput ?? new Date());
  today.setHours(0, 0, 0, 0);

  // Only the service types for this kind of vehicle, and any it was logged for or given an interval.
  const logged = serviceTypeSummaries.map((s) => ({ service_type_id: s.service_type_id }));
  const forVehicle = serviceTypesForVehicle(allServiceTypes, {
    body_type: vehicle.body_type,
    make: vehicle.make,
    maintenance_logs: [...(vehicle.maintenance_logs ?? []), ...logged],
    interval_overrides: vehicleIntervalOverrides,
  });

  const items = forVehicle
    .map((st): UpcomingMaintenanceItemData<TId> | null => {
      const summary = serviceTypeSummaries.find((s) => s.service_type_id === st.id);
      let lastPerformedDate = summary?.last_log_date ? parseLocalDate(summary.last_log_date) : null;
      let lastPerformedMileage = summary?.last_log_mileage ?? null;

      // A service is also "performed" when a service type that resets it was logged more recently.
      const resettingServiceTypes = allServiceTypes.filter((parentSt) => parentSt.resets?.includes(st.id));

      for (const resettingSt of resettingServiceTypes) {
        const resettingSummary = serviceTypeSummaries.find((s) => s.service_type_id === resettingSt.id);

        if (resettingSummary?.last_log_date) {
          const resetDate = parseLocalDate(resettingSummary.last_log_date);
          if (!lastPerformedDate || resetDate > lastPerformedDate) {
            lastPerformedDate = resetDate;
          }
        }

        if (resettingSummary?.last_log_mileage != null) {
          if (lastPerformedMileage == null || resettingSummary.last_log_mileage > lastPerformedMileage) {
            lastPerformedMileage = resettingSummary.last_log_mileage;
          }
        }
      }

      const override = vehicleIntervalOverrides.find((ov) => ov.service_type_id === st.id);
      const intervalDays = override?.override_interval_days ?? st.recommended_interval_days;
      const intervalKm = override?.override_interval_km ?? st.recommended_interval_km;

      if (!intervalDays && !intervalKm) {
        return null; // Skip services with no defined interval
      }

      const baseDate =
        lastPerformedDate || (vehicle.acquisition_date ? parseLocalDate(vehicle.acquisition_date) : null);
      const baseMileage = lastPerformedMileage ?? vehicle.initial_mileage;

      let status: UpcomingMaintenanceItemData["status"];
      let message: string;
      let byDateInfo: NonNullable<UpcomingMaintenanceItemData["details"]>["byDate"] | undefined;
      let byMileageInfo: NonNullable<UpcomingMaintenanceItemData["details"]>["byMileage"] | undefined;
      let overdueByDate = false;
      let upcomingByDate = false;
      let overdueByMileage = false;
      let upcomingByMileage = false;

      // Date calculation
      if (intervalDays && baseDate) {
        const dueDate = new Date(baseDate);
        dueDate.setDate(dueDate.getDate() + intervalDays);
        // Both are local midnights; rounding absorbs the hour a DST change adds or removes.
        const remainingDays = Math.round((dueDate.getTime() - today.getTime()) / MS_PER_DAY);
        byDateInfo = { due: formatDate(dueDate), remainingDays };
        if (remainingDays <= 0) overdueByDate = true;
        else if (remainingDays <= UPCOMING_THRESHOLD_DAYS) upcomingByDate = true;
      }

      // Mileage calculation
      if (intervalKm && typeof baseMileage === "number") {
        const dueMileage = baseMileage + intervalKm;
        const remainingKm = dueMileage - currentMileage;
        byMileageInfo = { due: dueMileage, remainingKm };
        if (remainingKm <= 0) overdueByMileage = true;
        else if (remainingKm <= UPCOMING_THRESHOLD_KM) upcomingByMileage = true;
      }

      // Determine status
      if (!lastPerformedDate && lastPerformedMileage == null) {
        status = "NeverDone";
        message = "No record of this service being performed.";
      } else if (overdueByDate || overdueByMileage) {
        status = "Overdue";
        if (overdueByDate && overdueByMileage) {
          message = `Overdue by ${days(Math.abs(byDateInfo!.remainingDays))} and ${dist(Math.abs(byMileageInfo!.remainingKm))}`;
        } else if (overdueByDate) {
          message = `Overdue by ${days(Math.abs(byDateInfo!.remainingDays))}`;
        } else {
          message = `Overdue by ${dist(Math.abs(byMileageInfo!.remainingKm))}`;
        }
      } else if (upcomingByDate || upcomingByMileage) {
        status = "Upcoming";
        if (upcomingByDate && upcomingByMileage) {
          message = `Due in ${days(byDateInfo!.remainingDays)} or ${dist(byMileageInfo!.remainingKm)}`;
        } else if (upcomingByDate) {
          message = `Due in ${days(byDateInfo!.remainingDays)}`;
        } else {
          message = `Due in ${dist(byMileageInfo!.remainingKm)}`;
        }
      } else {
        status = "OK";
        const dueParts: string[] = [];
        if (byDateInfo) dueParts.push(`in ${days(byDateInfo.remainingDays)}`);
        if (byMileageInfo) dueParts.push(`in ${dist(byMileageInfo.remainingKm)}`);
        message = dueParts.length ? `Next due ${dueParts.join(" or ")}` : "Up to date";
      }

      return {
        serviceTypeId: st.id,
        serviceTypeName: st.name,
        status,
        message,
        details: {
          byDate: byDateInfo,
          byMileage: byMileageInfo,
          lastPerformed: {
            date: lastPerformedDate ? formatDate(lastPerformedDate) : null,
            mileage: lastPerformedMileage,
          },
        },
      };
    })
    .filter((item): item is UpcomingMaintenanceItemData<TId> => item !== null);

  return items.sort((a, b) => STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status]);
}
