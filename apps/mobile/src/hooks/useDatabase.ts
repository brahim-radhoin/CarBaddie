import { showSuccess } from "@/components/SuccessTick";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as repo from "../db/repository";
import { triggerBackgroundCloudPush } from "../services/googleDrive";
import { haptic } from "../haptics";
import type {
  VehicleRead, VehicleCreate, VehicleUpdate,
  ServiceTypeRead, ServiceTypeCreate, ServiceTypeUpdate,
  MaintenanceLogRead, MaintenanceLogCreate, MaintenanceLogUpdate,
  VehicleServiceIntervalOverrideCreate, VehicleServiceIntervalOverrideRead,
  ServiceTypeLogSummary, CustomFieldRead, Preferences,
  OdometerReadingCreate, OdometerReadingRead,
  FuelEntryCreate, FuelEntryRead, FuelEntryUpdate,
  ServiceEventRead, ServiceEventCreate, ServiceEventUpdate,
} from "../types";

// ====================================================================
// QUERY KEYS — Same structure as the PC app
// ====================================================================

export const queryKeys = {
  vehicles: {
    all: () => ["vehicles"] as const,
    one: (id: string) => ["vehicles", String(id)] as const,
  },
  serviceTypes: {
    all: () => ["serviceTypes"] as const,
    one: (id: string) => ["serviceTypes", String(id)] as const,
    customFields: (id: string) => ["serviceTypes", String(id), "fields"] as const,
  },
  logs: {
    all: () => ["logs"] as const,
    one: (id: string) => ["logs", String(id)] as const,
    forVehicle: (vehicleId: string) => ["logs", "vehicle", String(vehicleId)] as const,
    forServiceType: (vehicleId: string, stId: string) =>
      ["logs", "vehicle", String(vehicleId), "serviceType", String(stId)] as const,
  },
  // Under "logs" so invalidating a vehicle's logs refreshes its visits too.
  visits: {
    one: (id: string) => ["logs", "visit", String(id)] as const,
    forVehicle: (vehicleId: string) => ["logs", "vehicle", String(vehicleId), "visits"] as const,
  },
  summaries: {
    forVehicle: (vehicleId: string) => ["summaries", String(vehicleId)] as const,
  },
  preferences: () => ["preferences"] as const,
  garageOrder: () => ["preferences", "garage_order"] as const,
  fuelPrice: () => ["preferences", "fuel_price"] as const,
};

// ====================================================================
// PREFERENCES (synced: currency, distance unit)
// ====================================================================

export function usePreferences() {
  return useQuery<Preferences>({
    queryKey: queryKeys.preferences(),
    queryFn: () => repo.getPreferences(),
  });
}

export function useSetPreference() {
  const qc = useQueryClient();
  return useMutation<void, Error, { key: keyof Preferences; value: string }>({
    mutationFn: ({ key, value }) => repo.setPreference(key, value as Preferences[typeof key]),
    onSuccess: () => {
      qc.invalidateQueries(); // every money and distance on screen depends on these
      triggerBackgroundCloudPush();
      haptic.selection();
    },
  });
}

/** The order the user arranged the garage in (synced; see core vehicles/garage.ts). */
/** Garages or fuel stations used before (most used first), offered under those fields. */
export function usePlaces(kind: "garage" | "station") {
  return useQuery<string[]>({
    queryKey: ["places", kind],
    queryFn: () => repo.getPlaces(kind),
  });
}

/** One fuel type's price, millionths of the currency per litre (synced, shared by its vehicles). */
export function useFuelPrice(fuelType: string) {
  return useQuery<number | null>({
    queryKey: [...queryKeys.fuelPrice(), fuelType],
    queryFn: () => repo.getFuelPrice(fuelType),
  });
}

/** Every fuel type's price, for Settings. */
export function useFuelPrices() {
  return useQuery<Record<string, number | null>>({
    queryKey: [...queryKeys.fuelPrice(), "all"],
    queryFn: () => repo.getFuelPrices(),
  });
}

/** The single price from before fuel types, while it exists (Settings shows it to correct or clear). */
export function useOldFuelPrice() {
  return useQuery<number | null>({
    queryKey: [...queryKeys.fuelPrice(), "old"],
    queryFn: () => repo.getOldFuelPrice(),
  });
}

export function useSetOldFuelPrice() {
  const qc = useQueryClient();
  return useMutation<void, Error, number | null>({
    mutationFn: (price) => repo.setOldFuelPrice(price),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.fuelPrice() });
      triggerBackgroundCloudPush();
    },
  });
}

export function useSetFuelPrice() {
  const qc = useQueryClient();
  return useMutation<void, Error, { fuelType: string; price: number | null }>({
    mutationFn: ({ fuelType, price }) => repo.setFuelPrice(fuelType, price),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.fuelPrice() });
      triggerBackgroundCloudPush();
    },
  });
}

export function useGarageOrder() {
  return useQuery<string[]>({
    queryKey: queryKeys.garageOrder(),
    queryFn: () => repo.getGarageOrder(),
  });
}

export function useSetGarageOrder() {
  const qc = useQueryClient();
  return useMutation<void, Error, string[], { previous?: string[] }>({
    mutationFn: (ids) => repo.setGarageOrder(ids),
    // Shown at once, so the arrows feel direct; put back if the write fails.
    onMutate: async (ids) => {
      await qc.cancelQueries({ queryKey: queryKeys.garageOrder() });
      const previous = qc.getQueryData<string[]>(queryKeys.garageOrder());
      qc.setQueryData(queryKeys.garageOrder(), ids);
      haptic.selection(); // the row moves now, so the tick comes now too
      return { previous };
    },
    onError: (_e, _ids, context) => qc.setQueryData(queryKeys.garageOrder(), context?.previous),
    onSuccess: () => triggerBackgroundCloudPush(),
    onSettled: () => qc.invalidateQueries({ queryKey: queryKeys.garageOrder() }),
  });
}

// ====================================================================
// VEHICLE HOOKS
// ====================================================================

export function useVehicles() {
  return useQuery<VehicleRead[]>({
    queryKey: queryKeys.vehicles.all(),
    queryFn: () => repo.getAllVehicles(),
  });
}

export function useVehicle(vehicleId?: string) {
  const id = vehicleId || undefined;
  const qc = useQueryClient();
  return useQuery<VehicleRead | null>({
    queryKey: queryKeys.vehicles.one(id!),
    queryFn: () => repo.getVehicleById(id!),
    enabled: !!id,
    // The garage already holds this vehicle (the same record): show it at once instead of a loading frame
    // between the deck and the vehicle page; the page's own read refreshes it right after.
    initialData: () => qc.getQueryData<VehicleRead[]>(queryKeys.vehicles.all())?.find((v) => v.id === id),
    initialDataUpdatedAt: () => qc.getQueryState(queryKeys.vehicles.all())?.dataUpdatedAt,
  });
}

export function useAddVehicle() {
  const qc = useQueryClient();
  return useMutation<VehicleRead, Error, VehicleCreate>({
    mutationFn: (data) => repo.createVehicle(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.vehicles.all() });
      triggerBackgroundCloudPush();
      haptic.success();
    },
  });
}

export function useUpdateVehicle() {
  const qc = useQueryClient();
  return useMutation<VehicleRead, Error, { id: string; data: VehicleUpdate }>({
    mutationFn: ({ id, data }) => repo.updateVehicle(id, data),
    onSuccess: (updated) => {
      qc.invalidateQueries({ queryKey: queryKeys.vehicles.all() });
      qc.setQueryData(queryKeys.vehicles.one(updated.id), updated);
      triggerBackgroundCloudPush();
      haptic.success();
    },
  });
}

/**
 * Star or unstar a vehicle (the deck is the starred ones, core vehicles/garage.ts). The list updates
 * before the write so the card moves under the finger; put back if the write fails.
 */
export function useSetFavorite() {
  const qc = useQueryClient();
  return useMutation<VehicleRead, Error, { id: string; favorite: boolean }, { previous?: VehicleRead[] }>({
    mutationFn: ({ id, favorite }) => repo.updateVehicle(id, { is_favorite: favorite }),
    onMutate: async ({ id, favorite }) => {
      haptic.selection();
      await qc.cancelQueries({ queryKey: queryKeys.vehicles.all() });
      const previous = qc.getQueryData<VehicleRead[]>(queryKeys.vehicles.all());
      if (previous) qc.setQueryData(queryKeys.vehicles.all(), previous.map((v) => (v.id === id ? { ...v, is_favorite: favorite } : v)));
      return { previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) qc.setQueryData(queryKeys.vehicles.all(), context.previous);
    },
    onSuccess: () => triggerBackgroundCloudPush(),
    onSettled: () => qc.invalidateQueries({ queryKey: queryKeys.vehicles.all() }),
  });
}

export function useDeleteVehicle() {
  const qc = useQueryClient();
  return useMutation<void, Error, string>({
    mutationFn: (id) => repo.deleteVehicle(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.vehicles.all() });
      triggerBackgroundCloudPush();
      haptic.warning();
    },
  });
}

// ====================================================================
// SERVICE TYPE HOOKS
// ====================================================================

export function useServiceTypes() {
  return useQuery<ServiceTypeRead[]>({
    queryKey: queryKeys.serviceTypes.all(),
    queryFn: () => repo.getAllServiceTypes(),
  });
}

export function useServiceType(id?: string) {
  const numId = id || undefined;
  return useQuery<ServiceTypeRead | null>({
    queryKey: queryKeys.serviceTypes.one(numId!),
    queryFn: () => repo.getServiceTypeById(numId!),
    enabled: !!numId,
  });
}

export function useAddServiceType() {
  const qc = useQueryClient();
  return useMutation<ServiceTypeRead, Error, ServiceTypeCreate>({
    mutationFn: (data) => repo.createServiceType(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.serviceTypes.all() });
      haptic.success();
    },
  });
}

export function useUpdateServiceType() {
  const qc = useQueryClient();
  return useMutation<ServiceTypeRead, Error, { id: string; data: ServiceTypeUpdate }>({
    mutationFn: ({ id, data }) => repo.updateServiceType(id, data),
    onSuccess: (updated) => {
      qc.invalidateQueries({ queryKey: queryKeys.serviceTypes.all() });
      qc.setQueryData(queryKeys.serviceTypes.one(updated.id), updated);
      haptic.success();
    },
  });
}

export function useDeleteServiceType() {
  const qc = useQueryClient();
  return useMutation<void, Error, string>({
    mutationFn: (id) => repo.deleteServiceType(id),
    // Its logs lose their type and its interval overrides go too: other queries change as well.
    onSuccess: () => {
      qc.invalidateQueries();
      haptic.warning();
    },
  });
}

export function useCustomFieldsForServiceType(serviceTypeId?: string) {
  const numId = serviceTypeId || undefined;
  return useQuery<CustomFieldRead[]>({
    queryKey: queryKeys.serviceTypes.customFields(numId!),
    queryFn: () => repo.getCustomFieldsForServiceType(numId!),
    enabled: !!numId,
  });
}

// ====================================================================
// MAINTENANCE LOG HOOKS
// ====================================================================

// Logs, visits, readings and overrides are part of VehicleRead (current mileage, what is due),
// and the garage deck reads the vehicle list, not one vehicle. Invalidating the "vehicles"
// prefix refreshes both; `vehicles.one(id)` alone left the deck on the old mileage.

export function useLogsForVehicle(vehicleId?: string) {
  const id = vehicleId || undefined;
  return useQuery<MaintenanceLogRead[]>({
    queryKey: queryKeys.logs.forVehicle(id!),
    queryFn: () => repo.getLogsForVehicle(id!),
    enabled: !!id,
  });
}

export function useLogsForServiceType(vehicleId?: string, serviceTypeId?: string) {
  const vId = vehicleId || undefined;
  const stId = serviceTypeId || undefined;
  return useQuery<MaintenanceLogRead[]>({
    queryKey: queryKeys.logs.forServiceType(vId!, stId!),
    queryFn: () => repo.getLogsForVehicle(vId!, stId!),
    enabled: !!vId && !!stId,
  });
}

export function useMaintenanceLog(logId?: string) {
  const id = logId || undefined;
  return useQuery<MaintenanceLogRead | null>({
    queryKey: queryKeys.logs.one(id!),
    queryFn: () => repo.getLogById(id!),
    enabled: !!id,
  });
}

export function useAddMaintenanceLog() {
  const qc = useQueryClient();
  return useMutation<MaintenanceLogRead, Error, { vehicleId: string; data: MaintenanceLogCreate }>({
    mutationFn: ({ vehicleId, data }) => repo.createMaintenanceLog(vehicleId, data),
    onSuccess: (_, { vehicleId }) => {
      qc.invalidateQueries({ queryKey: queryKeys.vehicles.all() });
      qc.invalidateQueries({ queryKey: queryKeys.logs.forVehicle(vehicleId) });
      qc.invalidateQueries({ queryKey: queryKeys.summaries.forVehicle(vehicleId) });
      triggerBackgroundCloudPush();
      haptic.success();
    },
  });
}

export function useUpdateMaintenanceLog() {
  const qc = useQueryClient();
  return useMutation<MaintenanceLogRead, Error, { logId: string; data: MaintenanceLogUpdate }>({
    mutationFn: ({ logId, data }) => repo.updateMaintenanceLog(logId, data),
    onSuccess: (updated) => {
      qc.invalidateQueries({ queryKey: queryKeys.vehicles.all() });
      qc.invalidateQueries({ queryKey: queryKeys.logs.forVehicle(updated.vehicle_id) });
      qc.invalidateQueries({ queryKey: queryKeys.summaries.forVehicle(updated.vehicle_id) });
      qc.setQueryData(queryKeys.logs.one(updated.id), updated);
      triggerBackgroundCloudPush();
      haptic.success();
    },
  });
}

export function useDeleteMaintenanceLog() {
  const qc = useQueryClient();
  return useMutation<void, Error, { logId: string; vehicleId: string }>({
    mutationFn: ({ logId }) => repo.deleteMaintenanceLog(logId),
    onSuccess: (_, { vehicleId }) => {
      qc.invalidateQueries({ queryKey: queryKeys.vehicles.all() });
      qc.invalidateQueries({ queryKey: queryKeys.logs.forVehicle(vehicleId) });
      qc.invalidateQueries({ queryKey: queryKeys.summaries.forVehicle(vehicleId) });
      triggerBackgroundCloudPush();
      haptic.warning();
    },
  });
}

// ====================================================================
// ODOMETER READING HOOKS (readings are part of VehicleRead)
// ====================================================================

export function useAddOdometerReading() {
  const qc = useQueryClient();
  return useMutation<OdometerReadingRead, Error, { vehicleId: string; data: OdometerReadingCreate }>({
    mutationFn: ({ vehicleId, data }) => repo.addOdometerReading(vehicleId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.vehicles.all() });
      triggerBackgroundCloudPush();
      haptic.success();
    },
  });
}

export function useDeleteOdometerReading() {
  const qc = useQueryClient();
  return useMutation<void, Error, { readingId: string; vehicleId: string }>({
    mutationFn: ({ readingId }) => repo.deleteOdometerReading(readingId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.vehicles.all() });
      triggerBackgroundCloudPush();
      haptic.warning();
    },
  });
}

// ====================================================================
// FUEL HOOKS (fill-ups are part of VehicleRead; the pump odometer feeds current_mileage)
// ====================================================================

export function useAddFuelEntry() {
  const qc = useQueryClient();
  return useMutation<FuelEntryRead, Error, { vehicleId: string; data: FuelEntryCreate }>({
    mutationFn: ({ vehicleId, data }) => repo.addFuelEntry(vehicleId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.vehicles.all() });
      triggerBackgroundCloudPush();
      haptic.success();
      showSuccess();
    },
  });
}

export function useUpdateFuelEntry() {
  const qc = useQueryClient();
  return useMutation<FuelEntryRead, Error, { entryId: string; vehicleId: string; data: FuelEntryUpdate }>({
    mutationFn: ({ entryId, data }) => repo.updateFuelEntry(entryId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.vehicles.all() });
      triggerBackgroundCloudPush();
      haptic.success();
      showSuccess();
    },
  });
}

export function useDeleteFuelEntry() {
  const qc = useQueryClient();
  return useMutation<void, Error, { entryId: string; vehicleId: string }>({
    mutationFn: ({ entryId }) => repo.deleteFuelEntry(entryId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.vehicles.all() });
      triggerBackgroundCloudPush();
      haptic.warning();
    },
  });
}

// ====================================================================
// GARAGE VISIT HOOKS (service events; their items are maintenance logs)
// ====================================================================

/** Newest first; logs recorded on their own come back as single-item visits (`standalone: true`). */
export function useVisitsForVehicle(vehicleId?: string) {
  const id = vehicleId || undefined;
  return useQuery<ServiceEventRead[]>({
    queryKey: queryKeys.visits.forVehicle(id!),
    queryFn: () => repo.getVisitsForVehicle(id!),
    enabled: !!id,
  });
}

export function useServiceEvent(visitId?: string) {
  const id = visitId || undefined;
  return useQuery<ServiceEventRead | null>({
    queryKey: queryKeys.visits.one(id!),
    queryFn: () => repo.getServiceEvent(id!),
    enabled: !!id,
  });
}

function useInvalidateVisits() {
  const qc = useQueryClient();
  return (vehicleId: string, feel: "success" | "warning" = "success") => {
    haptic[feel]();
    if (feel === "success") showSuccess();
    qc.invalidateQueries({ queryKey: queryKeys.vehicles.all() });
    qc.invalidateQueries({ queryKey: queryKeys.logs.all() }); // includes the visit keys
    qc.invalidateQueries({ queryKey: queryKeys.summaries.forVehicle(vehicleId) });
    triggerBackgroundCloudPush();
  };
}

export function useAddServiceEvent() {
  const invalidate = useInvalidateVisits();
  return useMutation<ServiceEventRead, Error, { vehicleId: string; data: ServiceEventCreate }>({
    mutationFn: ({ vehicleId, data }) => repo.createServiceEvent(vehicleId, data),
    onSuccess: (visit) => invalidate(visit.vehicle_id),
  });
}

export function useUpdateServiceEvent() {
  const invalidate = useInvalidateVisits();
  return useMutation<ServiceEventRead, Error, { visitId: string; data: ServiceEventUpdate }>({
    mutationFn: ({ visitId, data }) => repo.updateServiceEvent(visitId, data),
    onSuccess: (visit) => invalidate(visit.vehicle_id),
  });
}

export function useDeleteServiceEvent() {
  const invalidate = useInvalidateVisits();
  return useMutation<void, Error, { visitId: string; vehicleId: string }>({
    mutationFn: ({ visitId }) => repo.deleteServiceEvent(visitId),
    onSuccess: (_, { vehicleId }) => invalidate(vehicleId, "warning"),
  });
}

// ====================================================================
// INTERVAL OVERRIDE HOOKS
// ====================================================================

export function useUpsertIntervalOverride() {
  const qc = useQueryClient();
  return useMutation<VehicleServiceIntervalOverrideRead, Error, {
    vehicleId: string; serviceTypeId: string; data: VehicleServiceIntervalOverrideCreate;
  }>({
    mutationFn: ({ vehicleId, serviceTypeId, data }) =>
      repo.upsertIntervalOverride(vehicleId, serviceTypeId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.vehicles.all() });
      triggerBackgroundCloudPush();
      haptic.success();
    },
  });
}

export function useDeleteIntervalOverride() {
  const qc = useQueryClient();
  return useMutation<void, Error, { vehicleId: string; serviceTypeId: string }>({
    mutationFn: ({ vehicleId, serviceTypeId }) =>
      repo.deleteIntervalOverride(vehicleId, serviceTypeId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.vehicles.all() });
      triggerBackgroundCloudPush();
      haptic.warning();
    },
  });
}

// ====================================================================
// SUMMARY HOOKS
// ====================================================================

export function useServiceTypeSummaries(vehicleId?: string) {
  const id = vehicleId || undefined;
  return useQuery<ServiceTypeLogSummary[]>({
    queryKey: queryKeys.summaries.forVehicle(id!),
    queryFn: () => repo.getServiceTypeSummaries(id!),
    enabled: !!id,
  });
}
