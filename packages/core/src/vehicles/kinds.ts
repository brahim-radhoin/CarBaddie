// Which kinds of vehicle a service type is for: a snowmobile has no tyres to rotate and a car no chain to
// lube, so each vehicle lists, reminds about and offers only the service types of its kind.
//
// The kind comes from the body type (vehicles/body-types.ts), resolved the way the outline is drawn, so the
// list and the drawing agree on every device. `service_types.vehicle_kinds` (migration v12) holds the kinds
// the user chose, comma separated; NULL means not chosen: a built-in then takes its kinds from its slug
// (stable forever) and a service type the user made is for every kind, the same on every device. A kind a
// newer app knows passes through and is kept; this app just never matches it.
//
// A service type already logged or given an interval on a vehicle stays listed for it, whatever its kinds:
// history never disappears.

import { drawableBodyType, type BodyTypeId } from "./body-types.ts";

export type VehicleKind = "car" | "motorbike" | "snowmobile";

/** Every kind, in the order forms show them. */
export const VEHICLE_KINDS: readonly { id: VehicleKind; label: string; plural: string }[] = [
  { id: "car", label: "Car", plural: "Cars" },
  { id: "motorbike", label: "Motorbike", plural: "Motorbikes" },
  { id: "snowmobile", label: "Snowmobile", plural: "Snowmobiles" },
];
const ALL: readonly VehicleKind[] = VEHICLE_KINDS.map((k) => k.id);

export function isVehicleKind(value: unknown): value is VehicleKind {
  return typeof value === "string" && (ALL as readonly string[]).includes(value);
}

const KIND_OF_BODY: Record<BodyTypeId, VehicleKind> = {
  car: "car",
  sedan: "car",
  estate: "car",
  coupe: "car",
  suv: "car",
  pickup: "car",
  motorbike: "motorbike",
  snowmobile: "snowmobile",
};

/** The kind of a vehicle, from its stored body type (or, unset, a guess from its make, as the outline). */
export function vehicleKind(v: { body_type?: string | null; make?: string | null }): VehicleKind {
  return KIND_OF_BODY[drawableBodyType(v.body_type, v.make ?? "")];
}

const CAR: readonly VehicleKind[] = ["car"];
const ROAD: readonly VehicleKind[] = ["car", "motorbike"];
const BIKE: readonly VehicleKind[] = ["motorbike"];
const SLED: readonly VehicleKind[] = ["snowmobile"];

/** The kinds a built-in is for, by slug; a slug not listed is for every kind. */
export const KINDS_OF_SLUG: Readonly<Record<string, readonly VehicleKind[]>> = {
  "timing-belt-replacement": CAR,
  "serpentine-belt-replacement": CAR,
  "tire-rotation": CAR,
  "tire-replacement": ROAD,
  "wheel-alignment": CAR,
  "brake-pads-front": ROAD,
  "brake-pads-rear": ROAD,
  "brake-rotors": ROAD,
  "transmission-fluid-change": CAR,
  "power-steering-fluid-change": CAR,
  "differential-fluid-change": CAR,
  "cabin-air-filter-replacement": CAR,
  "wiper-blade-replacement": CAR,
  "major-service": CAR,
  "chain-lube": BIKE,
  "chain-sprockets-replacement": BIKE,
  "fork-oil-change": BIKE,
  "valve-clearance-check": BIKE,
  "drive-belt-replacement": SLED,
  "chaincase-oil-change": SLED,
  "track-adjustment": SLED,
  "ski-carbides-replacement": SLED,
  "clutch-service": SLED,
};

/** The stored list as written ("car,motorbike"); null when unset. Unknown kinds are kept. */
export function parseVehicleKinds(stored: string | null | undefined): string[] | null {
  if (stored == null) return null;
  return [...new Set(stored.split(",").map((s) => s.trim()).filter(Boolean))];
}

/** The kinds as stored: in form order, known ones first, then any a newer app wrote. */
export function serializeVehicleKinds(kinds: readonly string[]): string {
  const set = new Set(kinds);
  return [...ALL.filter((k) => set.has(k)), ...[...set].filter((k) => !isVehicleKind(k))].join(",");
}

/** The kinds a service type is for: the ones chosen, else its built-in's, else every kind. */
export function serviceTypeKinds(st: { slug?: string | null; vehicle_kinds?: string | null }): string[] {
  const chosen = parseVehicleKinds(st.vehicle_kinds);
  if (chosen) return chosen;
  return [...((st.slug && KINDS_OF_SLUG[st.slug]) || ALL)];
}

/** "Cars and motorbikes", "Snowmobiles", or null when it is for every kind this app knows. */
export function describeVehicleKinds(st: { slug?: string | null; vehicle_kinds?: string | null }): string | null {
  const kinds = new Set(serviceTypeKinds(st));
  const known = VEHICLE_KINDS.filter((k) => kinds.has(k.id));
  if (known.length === ALL.length) return null;
  if (known.length === 0) return "No vehicles";
  const words = known.map((k, i) => (i === 0 ? k.plural : k.plural.toLowerCase()));
  return words.length === 1 ? words[0] : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/** What a vehicle needs to know which service types are for it. */
export interface KindVehicle {
  body_type?: string | null;
  make?: string | null;
  maintenance_logs?: readonly { service_type_id?: string | number | null }[];
  interval_overrides?: readonly { service_type_id: string | number }[];
}

/**
 * The service types for a vehicle: those of its kind, and any it has been logged for or given an interval
 * (history never disappears). Keeps the order. `keep` also keeps one more id (the type a form has picked).
 */
export function serviceTypesForVehicle<T extends { id: string | number; slug?: string | null; vehicle_kinds?: string | null }>(
  types: readonly T[],
  vehicle: KindVehicle | null | undefined,
  keep?: string | number | null,
): T[] {
  if (!vehicle) return [...types];
  const kind = vehicleKind(vehicle);
  const used = new Set<string | number>();
  for (const l of vehicle.maintenance_logs ?? []) if (l.service_type_id != null) used.add(l.service_type_id);
  for (const o of vehicle.interval_overrides ?? []) used.add(o.service_type_id);
  if (keep != null && keep !== "") used.add(keep);
  return types.filter((t) => used.has(t.id) || serviceTypeKinds(t).includes(kind));
}
