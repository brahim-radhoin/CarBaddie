import { useMemo } from "react";
import {
  CONSUMPTION_LABEL,
  DEFAULT_PREFERENCES,
  KM_PER_MILE,
  VOLUME_LABEL,
  formatConsumption,
  formatDistance,
  formatMoney,
  formatAmount,
  currencySymbol,
  formatUnitPrice,
  formatVolume,
  fromDisplayDistance,
  fuelPriceToInput,
  parseFuelPrice,
  parseVolume,
  toDisplayDistance,
  toDisplayConsumption,
} from "@carbaddie/core";
import { usePreferences } from "./useDatabase";

/**
 * Money, distance and fuel in the user's currency and units. Values are stored as cents, km and
 * ml; convert typed distances back with `fromDisplay` (and volumes with `parseVolume`) before saving.
 */
export function useUnits() {
  const { data: prefs = DEFAULT_PREFERENCES } = usePreferences();
  return useMemo(() => {
    const unit = prefs.distance_unit;
    const volumeUnit = prefs.volume_unit;
    return {
      currency: prefs.currency,
      unit,
      /** "$12.50" */
      money: (cents: number) => formatMoney(cents, prefs.currency),
      /** The amount without the currency, for a figure whose label names it ("Total spent (TND)"). */
      amount: (cents: number) => formatAmount(cents, prefs.currency),
      /** "$", "€", "TND": for labels. */
      currencySymbol: currencySymbol(prefs.currency),
      /** "12,345 km" / "7,671 mi" */
      distance: (km: number) => formatDistance(km, unit),
      /** km → number in the shown unit */
      toDisplay: (km: number) => toDisplayDistance(km, unit),
      /** number typed in the shown unit → km; pass the stored km an edit form started from */
      fromDisplay: (value: number, previousKm?: number | null) => fromDisplayDistance(value, unit, previousKm),
      volumeUnit,
      /** "L" / "gal" */
      volumeLabel: VOLUME_LABEL[volumeUnit],
      /** "L/100 km" / "mpg (US)" */
      consumptionLabel: CONSUMPTION_LABEL[volumeUnit],
      /** "42.50 L" */
      volume: (ml: number) => formatVolume(ml, volumeUnit),
      /** a volume typed in the shown unit → ml, or null */
      parseVolume: (typed: string) => parseVolume(typed, volumeUnit),
      /** litres per 100 km → "6.4 L/100 km" / "36.8 mpg (US)" */
      consumption: (litresPer100Km: number) => formatConsumption(litresPer100Km, volumeUnit),
      /** litres per 100 km → the number shown (L/100 km, or mpg), for charts */
      consumptionValue: (litresPer100Km: number) => toDisplayConsumption(litresPer100Km, volumeUnit),
      /** a price typed per L or gal → millionths of the currency per litre, or null */
      parseFuelPrice: (typed: string) => parseFuelPrice(typed, volumeUnit),
      /** millionths per litre → the price per L or gal for an input ("2.525") */
      fuelPriceInput: (microPerLitre: number | null | undefined) => fuelPriceToInput(microPerLitre, volumeUnit),
      /** "$1.859/L" */
      unitPrice: (costMilli: number, volumeMl: number) => formatUnitPrice(costMilli, volumeMl, prefs.currency, volumeUnit),
      /** cents per km → "$0.12/km" / "$0.19/mi" */
      perDistance: (centsPerKm: number) => `${formatMoney(Math.round(unit === "mi" ? centsPerKm * KM_PER_MILE : centsPerKm), prefs.currency)}/${unit}`,
      /** cents per km → "$2.22 per 1,000 km": for maintenance, a fraction of a cent per km */
      perThousand: (centsPerKm: number) =>
        `${formatMoney(Math.round((unit === "mi" ? centsPerKm * KM_PER_MILE : centsPerKm) * 1000), prefs.currency)} per 1,000 ${unit}`,
    };
  }, [prefs.currency, prefs.distance_unit, prefs.volume_unit]);
}
