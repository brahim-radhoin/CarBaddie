// Money and distance: how they are stored and how they are shown.
//
// - Distances are stored in kilometres (odometer, intervals). The distance unit preference
//   only changes what is shown and typed.
// - Fuel volumes are stored in millilitres; the volume unit preference picks litres or gallons
//   and, with it, how consumption reads (L/100 km, or mpg).
// - Money is stored as integer thousandths of the currency unit (`*_milli`, schema v12; hundredths
//   before), so sums are exact and three-decimal currencies (TND) keep their last decimal.
//   There is one currency for all costs, a synced preference.

import type { DistanceUnit, Preferences, VolumeUnit } from "./types";

export const KM_PER_MILE = 1.609344;

export const DEFAULT_PREFERENCES: Preferences = { currency: "USD", distance_unit: "km", volume_unit: "l" };

/** Currencies offered in settings; any ISO 4217 code is accepted. */
export const COMMON_CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD", "CHF", "JPY", "TND", "MAD", "DZD", "AED", "SAR"] as const;

/** The currency an old per-device "currency symbol" setting meant. */
export const CURRENCY_BY_SYMBOL: Readonly<Record<string, string>> = { $: "USD", "€": "EUR", "£": "GBP" };

/** km → the unit shown, rounded to a whole number. */
export function toDisplayDistance(km: number, unit: DistanceUnit): number {
  return Math.round(unit === "mi" ? km / KM_PER_MILE : km);
}

/**
 * A distance typed in the unit shown → whole km. Pass the stored km the field started from:
 * when the typed value is still what that showed, it comes back unchanged (whole miles can't
 * hold every whole km, so converting back would otherwise move it by up to a kilometre).
 */
export function fromDisplayDistance(value: number, unit: DistanceUnit, previousKm?: number | null): number {
  if (previousKm != null && toDisplayDistance(previousKm, unit) === value) return previousKm;
  return Math.round(unit === "mi" ? value * KM_PER_MILE : value);
}

/** "12,345 km" / "7,671 mi". */
export function formatDistance(km: number, unit: DistanceUnit): string {
  return `${toDisplayDistance(km, unit).toLocaleString()} ${unit}`;
}

/** Stored money is in thousandths of the currency unit: 1 TND = 1000, $1 = 1000. */
export const MILLI_PER_UNIT = 1000;

// ISO 4217 minor units for the currencies that don't have two, so amounts read and parse right even where
// Intl doesn't know the currency (Hermes on some phones). Others ask Intl, else two.
const THREE_DECIMALS = new Set(["BHD", "IQD", "JOD", "KWD", "LYD", "OMR", "TND"]);
const NO_DECIMALS = new Set(["BIF", "CLP", "DJF", "GNF", "ISK", "JPY", "KMF", "KRW", "PYG", "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF"]);

/** How many decimals the currency has: 3 for TND, 0 for JPY, 2 for most. */
export function currencyDecimals(currency: string): number {
  if (THREE_DECIMALS.has(currency)) return 3;
  if (NO_DECIMALS.has(currency)) return 0;
  try {
    const d = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits;
    return typeof d === "number" && d >= 0 && d <= 3 ? d : 2;
  } catch {
    return 2;
  }
}

const fixedDigits = (currency: string) => {
  const d = currencyDecimals(currency);
  return { minimumFractionDigits: d, maximumFractionDigits: d };
};

/** "$12.50", "12,500 DT", "¥1,250": the locale's format for the currency, with the currency's own decimals. */
export function formatMoney(milli: number, currency: string): string {
  const amount = milli / MILLI_PER_UNIT;
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, ...fixedDigits(currency) }).format(amount);
  } catch {
    return `${amount.toFixed(currencyDecimals(currency))} ${currency}`; // unknown code or no Intl currency support
  }
}

/**
 * The amount alone, in the currency's own format ("1,009.000" for TND, "12.50" for USD), for a figure
 * whose label already names the currency ("Total spent (TND)"). Long amounts then fit beside other figures.
 */
export function formatAmount(milli: number, currency: string): string {
  const amount = milli / MILLI_PER_UNIT;
  try {
    // Formatted with the code, then the code taken out: works where formatToParts is missing too, and keeps
    // the currency's own decimals either way.
    const nf = new Intl.NumberFormat(undefined, { style: "currency", currency, currencyDisplay: "code", ...fixedDigits(currency) });
    if (typeof nf.formatToParts === "function") {
      return nf
        .formatToParts(amount)
        .filter((p) => p.type !== "currency" && !(p.type === "literal" && p.value.trim() === ""))
        .map((p) => p.value)
        .join("")
        .trim();
    }
    return nf.format(amount).replace(currency, "").trim();
  } catch {
    return amount.toFixed(currencyDecimals(currency));
  }
}

/** The currency as the amounts show it ("$", "CA$", "€", "TND"), for labels. */
export function currencySymbol(currency: string): string {
  try {
    const part = new Intl.NumberFormat(undefined, { style: "currency", currency })
      .formatToParts(0)
      .find((p) => p.type === "currency");
    return part?.value ?? currency;
  } catch {
    return currency;
  }
}

/** "0.00", "0.000", "0": an amount field's placeholder in the currency's decimals. */
export function moneyPlaceholder(currency: string): string {
  const d = currencyDecimals(currency);
  return d > 0 ? `0.${"0".repeat(d)}` : "0";
}

/** Stored thousandths → the plain number shown in an input, in the currency's decimals ("12.50", "12.500"; 0 → ""). */
export function moneyToInput(milli: number | null | undefined, currency = "USD"): string {
  return milli ? (milli / MILLI_PER_UNIT).toFixed(currencyDecimals(currency)) : "";
}

/**
 * A typed amount → thousandths, rounded to the currency's decimals. Accepts "12", "12.5", "12,50" and
 * thousands separators ("1,234.56", "1.234,56"). A lone comma before three digits ("1,234") groups thousands,
 * except in a three-decimal currency, where it is the decimal comma people type there ("12,500" dinars is
 * twelve and a half). Empty → 0. Returns null when it isn't a non-negative amount.
 */
export function parseMoney(input: string, currency = "USD"): number | null {
  const decimals = currencyDecimals(currency);
  let s = input.trim().replace(/[\s ']/g, "");
  if (!s) return 0;
  const lastDot = s.lastIndexOf(".");
  const lastComma = s.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) {
    // Both: the later one is the decimal separator.
    s = lastDot > lastComma ? s.replace(/,/g, "") : s.replace(/\./g, "").replace(",", ".");
  } else if (lastComma >= 0) {
    // Only commas: a decimal comma unless it groups thousands ("1,234", "1,234,567").
    const grouping = decimals === 3 ? /^\d{1,3}(,\d{3}){2,}$/ : /^\d{1,3}(,\d{3})+$/;
    s = grouping.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const step = 10 ** (3 - decimals);
  return Math.round((Number(s) * MILLI_PER_UNIT) / step) * step;
}

export function isCurrencyCode(value: string): boolean {
  return /^[A-Z]{3}$/.test(value);
}

// ------------------------------------------------------------------
// Fuel volume and consumption
// ------------------------------------------------------------------

export const ML_PER_UNIT: Readonly<Record<VolumeUnit, number>> = { l: 1000, gal_us: 3785.411784, gal_uk: 4546.09 };
export const VOLUME_UNITS: readonly VolumeUnit[] = ["l", "gal_us", "gal_uk"];
/** Short label after a number: "42.5 L", "11.2 gal". */
export const VOLUME_LABEL: Readonly<Record<VolumeUnit, string>> = { l: "L", gal_us: "gal", gal_uk: "gal" };
/** Name in settings. */
export const VOLUME_UNIT_NAME: Readonly<Record<VolumeUnit, string>> = { l: "Litres", gal_us: "US gallons", gal_uk: "UK gallons" };
/** How consumption reads in each volume unit. */
export const CONSUMPTION_LABEL: Readonly<Record<VolumeUnit, string>> = { l: "L/100 km", gal_us: "mpg (US)", gal_uk: "mpg (UK)" };

export function isVolumeUnit(value: unknown): value is VolumeUnit {
  return value === "l" || value === "gal_us" || value === "gal_uk";
}

/** The volume unit when none was chosen: gallons for miles, litres otherwise. */
export function defaultVolumeUnit(distance: DistanceUnit): VolumeUnit {
  return distance === "mi" ? "gal_us" : "l";
}

/** ml → the unit shown, unrounded. */
export function toDisplayVolume(ml: number, unit: VolumeUnit): number {
  return ml / ML_PER_UNIT[unit];
}

/** "42.50 L", "11.23 gal". */
export function formatVolume(ml: number, unit: VolumeUnit): string {
  return `${toDisplayVolume(ml, unit).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${VOLUME_LABEL[unit]}`;
}

/** ml → the plain number shown in an input ("42.5"); 0 → "". */
export function volumeToInput(ml: number | null | undefined, unit: VolumeUnit): string {
  return ml ? String(Math.round(toDisplayVolume(ml, unit) * 1000) / 1000) : "";
}

/**
 * A typed volume in the unit shown → whole millilitres. Accepts "42", "42.5", "42,5".
 * Null when it isn't a positive number.
 */
export function parseVolume(input: string, unit: VolumeUnit): number | null {
  const s = input.trim().replace(/[\s ']/g, "").replace(",", ".");
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s)) return null;
  const ml = Math.round(Number(s) * ML_PER_UNIT[unit]);
  return ml > 0 ? ml : null;
}

/** Litres per 100 km → the number shown: L/100 km as is, or miles per gallon. */
export function toDisplayConsumption(litresPer100Km: number, unit: VolumeUnit): number {
  if (unit === "l") return litresPer100Km;
  const kmPerLitre = 100 / litresPer100Km;
  return (kmPerLitre / KM_PER_MILE) * (ML_PER_UNIT[unit] / 1000);
}

/** "6.4 L/100 km", "36.8 mpg (US)". */
export function formatConsumption(litresPer100Km: number, unit: VolumeUnit): string {
  const value = toDisplayConsumption(litresPer100Km, unit);
  return `${value.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ${CONSUMPTION_LABEL[unit]}`;
}

/** A price per unit of volume, with the third decimal pumps show: "$1.859/L". */
export function formatUnitPrice(costMilli: number, volumeMl: number, currency: string, unit: VolumeUnit): string {
  const amount = costMilli / MILLI_PER_UNIT / toDisplayVolume(volumeMl, unit);
  let text: string;
  try {
    text = new Intl.NumberFormat(undefined, { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 3 }).format(amount);
  } catch {
    text = `${amount.toFixed(3)} ${currency}`;
  }
  return `${text}/${VOLUME_LABEL[unit]}`;
}

// ------------------------------------------------------------------
// Fuel price: millionths of the currency per litre, so a price typed per litre or per gallon (three
// decimals, as pumps show) comes back exactly as typed. Where the price
// is fixed, people ask for an amount ("20 dinars of fuel"): the litres follow from the price.
// ------------------------------------------------------------------

/** A price typed per the unit shown ("2.525" per L or per gal) → millionths per litre, or null. */
export function parseFuelPrice(input: string, unit: VolumeUnit): number | null {
  const s = input.trim().replace(/[\s ']/g, "").replace(",", ".");
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s)) return null;
  const perLitre = Number(s) / (ML_PER_UNIT[unit] / 1000);
  const micro = Math.round(perLitre * 1_000_000);
  return micro > 0 ? micro : null;
}

/** Millionths per litre → the number shown in an input, per the unit shown ("2.525"); null → "". */
export function fuelPriceToInput(microPerLitre: number | null | undefined, unit: VolumeUnit): string {
  if (!microPerLitre) return "";
  return String(Math.round((microPerLitre / 1_000_000) * (ML_PER_UNIT[unit] / 1000) * 1000) / 1000);
}

/** The price a fill-up was bought at, in millionths per litre. */
export function fuelPriceOf(costMilli: number, volumeMl: number): number | null {
  // (milli / 1000) currency over (ml / 1000) litres, in millionths.
  return volumeMl > 0 && costMilli > 0 ? Math.round((costMilli * 1_000_000) / volumeMl) : null;
}

/** How much fuel an amount buys at a price: whole millilitres. */
export function volumeFromCost(costMilli: number, microPerLitre: number): number | null {
  return costMilli > 0 && microPerLitre > 0 ? Math.round((costMilli * 1_000_000) / microPerLitre) : null;
}
