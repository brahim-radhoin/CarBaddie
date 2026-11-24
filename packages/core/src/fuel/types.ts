// Fuel types. A vehicle has one (vehicles.fuel_type, v11); each type has one price shared by every
// vehicle (synced preference rows, see repository getFuelPrice). Ids are stored and synced: never
// rename one. A string, not a union, where stored: a newer app may know more types.

export const FUEL_TYPES = [
  { id: "unleaded", label: "Unleaded" },
  { id: "unleaded_premium", label: "Premium unleaded" },
  { id: "diesel", label: "Diesel" },
  { id: "diesel_premium", label: "Premium diesel (Gasoil 50)" },
  { id: "lpg", label: "LPG" },
] as const;

export type FuelTypeId = (typeof FUEL_TYPES)[number]["id"];

/** What an unset fuel type counts as, the same on every device. */
export const DEFAULT_FUEL_TYPE: FuelTypeId = "unleaded";

export function isFuelTypeId(value: unknown): value is FuelTypeId {
  return FUEL_TYPES.some((t) => t.id === value);
}

/** The vehicle's fuel type: its own, or unleaded when unset. A type from a newer app passes through. */
export function vehicleFuelType(vehicle: { fuel_type?: string | null }): string {
  return vehicle.fuel_type || DEFAULT_FUEL_TYPE;
}

/** "Diesel"; a type this app doesn't know reads "Fuel". */
export function fuelTypeLabel(id: string): string {
  return FUEL_TYPES.find((t) => t.id === id)?.label ?? "Fuel";
}
