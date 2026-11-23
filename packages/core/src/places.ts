// Saved places (garages, fuel stations): which ones to offer under a field as the user types.

/** Up to `limit` saved places containing what is typed (any case), best first; none once it matches one exactly. */
export function matchPlaces(places: readonly string[], typed: string, limit = 6): string[] {
  const q = typed.trim().toLowerCase();
  if (q && places.some((p) => p.toLowerCase() === q)) return [];
  return (q ? places.filter((p) => p.toLowerCase().includes(q)) : places).slice(0, limit);
}
