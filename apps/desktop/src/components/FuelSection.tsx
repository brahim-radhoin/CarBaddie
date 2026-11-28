// Fuel for one vehicle: consumption figures, a fill-up form, and the fill-ups (newest first).
// The same words, numbers and order as the phone's Fuel screen (apps/mobile/app/vehicle/[id]/fuel.tsx).
import { showSuccess } from "./SuccessTick";
import { useEffect, useMemo, useRef, useState, FormEvent } from "react";
import {
  ValidationError,
  moneyToInput,
  computeFuelStats,
  fuelTrend,
  monthlyActivity,
  formatISO,
  fuelPriceOf,
  fuelTypeLabel,
  vehicleFuelType,
  parseMoney,
  parseWholeNumber,
  todayISO as localToday,
  volumeFromCost,
  volumeToInput,
} from "@carbaddie/core";
import type { FuelEntryRead, VehicleRead } from "../types";
import { useAddFuelEntry, useDeleteFuelEntry, useFuelPrice, useSetFuelPrice, useUpdateFuelEntry } from "../api";
import { useUnits } from "../hooks/useUnits";
import { useHistoryChecks } from "../hooks/useHistoryChecks";
import { cn } from "@/lib/utils";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Pencil, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { rowMotion } from "@/lib/motion";
import { PlaceField } from "./PlaceField";
import { RollingNumber } from "./RollingNumber";
import { FuelTrends } from "./Insights";
import { shakeInvalid } from "@/lib/shake";


export function FuelSection({ vehicle }: { vehicle: VehicleRead }) {
  const units = useUnits();
  const [editing, setEditing] = useState<FuelEntryRead | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const checks = useHistoryChecks(vehicle, { fuelEntryId: editing?.id });
  const add = useAddFuelEntry();
  const update = useUpdateFuelEntry();
  const isPending = add.isPending || update.isPending;
  const error = editing ? update.error : add.error;
  const { mutate: deleteEntry, isPending: isDeleting } = useDeleteFuelEntry();
  const stats = useMemo(() => computeFuelStats(vehicle.fuel_entries), [vehicle.fuel_entries]);
  const trend = useMemo(() => fuelTrend(vehicle.fuel_entries), [vehicle.fuel_entries]);
  const activity = useMemo(() => monthlyActivity(vehicle, localToday()), [vehicle]);

  const [date, setDate] = useState(() => localToday());
  const [mileage, setMileage] = useState("");
  const [volume, setVolume] = useState("");
  const [cost, setCost] = useState("");
  const [fullTank, setFullTank] = useState(true);
  const [missed, setMissed] = useState(false);
  const [station, setStation] = useState("");
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});

  // Where the price is fixed people ask for an amount ("20 dinars of fuel"): the price per litre is
  // remembered (synced), the litres are worked out from the amount, and typing litres overrides it.
  // The vehicle's fuel type picks the price: one price per type, shared by every vehicle on it.
  const fuelType = vehicleFuelType({ fuel_type: vehicle?.fuel_type });
  const { data: savedPrice = null } = useFuelPrice(fuelType);
  const setFuelPrice = useSetFuelPrice();
  const lastEntry = vehicle.fuel_entries[0];
  const defaultPrice = savedPrice ?? (lastEntry ? fuelPriceOf(lastEntry.cost_milli, lastEntry.volume_ml) : null);
  const [price, setPrice] = useState("");
  const [priceTouched, setPriceTouched] = useState(false);
  useEffect(() => {
    if (!priceTouched && !editing) setPrice(units.fuelPriceInput(defaultPrice));
  }, [defaultPrice, priceTouched, editing, units]);
  const costMilli = parseMoney(cost, units.currency);
  const priceMicro = units.parseFuelPrice(price);
  const workedOut = costMilli && priceMicro ? volumeFromCost(costMilli, priceMicro) : null;
  // An edit that keeps the amount and the price keeps the fill-up's exact volume.
  const editPrice = editing ? units.fuelPriceInput(fuelPriceOf(editing.cost_milli, editing.volume_ml)) : null;
  const keepsVolume = !!editing && costMilli === editing.cost_milli && price === editPrice;

  const serverErrors = error instanceof ValidationError ? error.fieldErrors : {};
  // A save the core refused shakes the fields it named, like a local check does.
  useEffect(() => {
    if (error instanceof ValidationError) shakeInvalid(formRef.current);
  }, [error]);
  const fieldError = (key: string) => localErrors[key] ?? serverErrors[key]?.[0];

  const clearForm = () => {
    setEditing(null);
    setMileage("");
    setVolume("");
    setCost("");
    setFullTank(true);
    setMissed(false);
    setStation("");
    setDate(localToday());
    setLocalErrors({});
    setPriceTouched(false);
  };

  const startEdit = (f: FuelEntryRead) => {
    add.reset();
    update.reset();
    setEditing(f);
    setDate(f.date);
    setMileage(String(units.toDisplay(f.mileage)));
    setVolume("");
    setCost(moneyToInput(f.cost_milli, units.currency));
    setPrice(units.fuelPriceInput(fuelPriceOf(f.cost_milli, f.volume_ml)));
    setPriceTouched(true);
    setFullTank(f.full_tank);
    setMissed(f.missed_previous);
    setStation(f.station ?? "");
    setLocalErrors({});
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    formRef.current?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    add.reset();
    update.reset();
    const typedMileage = parseWholeNumber(mileage);
    // Litres typed win; otherwise they are worked out from the amount and the price.
    const volumeMl = volume.trim() ? units.parseVolume(volume) : keepsVolume ? editing!.volume_ml : workedOut;
    const problems: Record<string, string> = {};
    if (typedMileage === null) problems.mileage = `Enter the odometer in ${units.unit} as a whole number.`;
    if (costMilli === null) problems.cost_milli = "Enter the amount paid, e.g. 20.";
    if (price.trim() && priceMicro === null) problems.fuel_price = `Enter the price of one ${units.volumeLabel}, e.g. 2.525.`;
    if (volumeMl === null && !problems.fuel_price) {
      problems.volume_ml = volume.trim() ? `Enter the fuel in ${units.volumeLabel}, e.g. 42.5.` : `Enter the price of one ${units.volumeLabel}, or the fuel in ${units.volumeLabel}.`;
    }
    setLocalErrors(problems);
    if (Object.keys(problems).length > 0) {
      shakeInvalid(formRef.current);
      return;
    }
    const entry = {
      date,
      mileage: units.fromDisplay(typedMileage!, editing?.mileage),
      volume_ml: volumeMl!,
      cost_milli: costMilli!,
      full_tank: fullTank,
      missed_previous: missed,
      station: station.trim() || null,
    };
    // The price typed for a new fill-up becomes the one the form starts from next time.
    const remember = () => {
      if (!editing && priceMicro && priceMicro !== savedPrice && !volume.trim()) setFuelPrice.mutate({ fuelType, price: priceMicro });
    };
    if (editing) update.mutate({ entryId: editing.id, vehicleId: vehicle.id, entry }, { onSuccess: () => { showSuccess(); clearForm(); } });
    else add.mutate({ vehicleId: vehicle.id, entry }, { onSuccess: () => { showSuccess(); remember(); clearForm(); } });
  };

  const last = vehicle.fuel_entries[0];
  const inputClass = "h-8 text-base font-mono bg-background";

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="kpi-card">
          <span className="text-xs font-medium text-muted-foreground">Average consumption</span>
          <div className="mt-2">
            <RollingNumber text={stats.average_l_per_100km != null ? units.consumption(stats.average_l_per_100km) : "Not yet"} className="font-mono text-xl font-semibold text-foreground tracking-tight" />
            <p className="text-sm text-foreground-secondary mt-0.5">
              {stats.average_l_per_100km != null ? `Over ${units.distance(stats.measured_km)}` : "Needs two full tanks"}
            </p>
          </div>
        </div>
        <div className="kpi-card">
          <span className="text-xs font-medium text-muted-foreground">Last consumption</span>
          <div className="mt-2">
            <RollingNumber text={stats.last_l_per_100km != null ? units.consumption(stats.last_l_per_100km) : "Not yet"} className="font-mono text-xl font-semibold text-foreground tracking-tight" />
            <p className="text-sm text-foreground-secondary mt-0.5">
              {last ? `Last fill-up ${formatISO(last.date)}` : "No fill-ups yet"}
            </p>
          </div>
        </div>
        <div className="kpi-card">
          <span className="text-xs font-medium text-muted-foreground">Fuel spent</span>
          <div className="mt-2">
            <RollingNumber text={units.money(stats.total_cost_milli)} className="font-mono text-xl font-semibold text-foreground tracking-tight" />
            <p className="text-sm text-foreground-secondary mt-0.5 font-mono">
              {units.volume(stats.total_volume_ml)} in {stats.fill_ups} {stats.fill_ups === 1 ? "fill-up" : "fill-ups"}
            </p>
          </div>
        </div>
        <div className="kpi-card">
          <span className="text-xs font-medium text-muted-foreground">Fuel cost per {units.unit}</span>
          <div className="mt-2">
            <RollingNumber text={stats.cost_per_km_milli != null ? units.perDistance(stats.cost_per_km_milli) : "Not yet"} className="font-mono text-xl font-semibold text-foreground tracking-tight" />
            <p className="text-sm text-foreground-secondary mt-0.5">From full tank to full tank</p>
          </div>
        </div>
      </div>

      {/* Consumption over time and fuel spent by month (core insights.ts), as on the phone */}
      <FuelTrends trend={trend} activity={activity} units={units} />

      <form ref={formRef} onSubmit={handleSubmit} className="rounded-lg border border-border bg-card p-4 space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-foreground">{editing ? `Edit fill-up of ${formatISO(editing.date)}` : "Add fill-up"}</h2>
          <p className="text-sm text-foreground-secondary mt-0.5">
            Consumption is measured from one full tank to the next; partial fills count towards the next full tank.
          </p>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="fuel_date" className="text-xs font-medium text-muted-foreground">Date</Label>
            <Input
              id="fuel_date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              min={checks.minDate}
              max={checks.maxDate}
              className={cn(inputClass, fieldError("date") && "border-destructive")}
            />
            {fieldError("date") && <p className="text-sm text-destructive">{fieldError("date")}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fuel_mileage" className="text-xs font-medium text-muted-foreground">Odometer ({units.unit})</Label>
            <Input
              id="fuel_mileage"
              inputMode="numeric"
              value={mileage}
              onChange={(e) => setMileage(e.target.value)}
              placeholder={vehicle.current_mileage != null ? String(units.toDisplay(vehicle.current_mileage)) : "e.g. 55000"}
              className={cn(inputClass, fieldError("mileage") && "border-destructive")}
            />
            {fieldError("mileage") ? (
              <p className="text-sm text-destructive">{fieldError("mileage")}</p>
            ) : (
              (() => {
                const warning = checks.odometerWarning(date, mileage);
                return warning ? <p className="text-sm text-warn">{warning}</p> : null;
              })()
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fuel_cost" className="text-xs font-medium text-muted-foreground">Amount paid ({units.currency})</Label>
            <Input
              id="fuel_cost"
              inputMode="decimal"
              value={cost}
              onChange={(e) => setCost(e.target.value)}
              placeholder="e.g. 20"
              className={cn(inputClass, fieldError("cost_milli") && "border-destructive")}
            />
            {fieldError("cost_milli") && <p className="text-sm text-destructive">{fieldError("cost_milli")}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fuel_price" className="text-xs font-medium text-muted-foreground">Price per {units.volumeLabel} · {fuelTypeLabel(fuelType)} ({units.currency})</Label>
            <Input
              id="fuel_price"
              inputMode="decimal"
              value={price}
              onChange={(e) => {
                setPriceTouched(true);
                setPrice(e.target.value);
              }}
              placeholder="e.g. 2.525"
              className={cn(inputClass, fieldError("fuel_price") && "border-destructive")}
            />
            {fieldError("fuel_price") && <p className="text-sm text-destructive">{fieldError("fuel_price")}</p>}
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] gap-3 items-start">
          <div className="space-y-1.5">
            <Label htmlFor="fuel_volume" className="text-xs font-medium text-muted-foreground">Fuel ({units.volumeLabel})</Label>
            <Input
              id="fuel_volume"
              inputMode="decimal"
              value={volume}
              onChange={(e) => setVolume(e.target.value)}
              placeholder={workedOut != null ? volumeToInput(workedOut, units.volumeUnit) : "e.g. 42.5"}
              className={cn(inputClass, fieldError("volume_ml") && "border-destructive")}
            />
            {fieldError("volume_ml") ? (
              <p className="text-sm text-destructive">{fieldError("volume_ml")}</p>
            ) : (
              <p className="text-sm text-foreground-secondary">{volume.trim() ? "As typed" : workedOut != null ? "Worked out from the amount and price" : "Worked out, or type it"}</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fuel_station" className="text-xs font-medium text-muted-foreground">Station (optional)</Label>
            <PlaceField
              id="fuel_station"
              kind="station"
              value={station}
              onChange={setStation}
              className={cn("h-8 text-base bg-background", fieldError("station") && "border-destructive")}
            />
            {fieldError("station") && <p className="text-sm text-destructive">{fieldError("station")}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-4 pb-1.5">
            <label className="flex items-center gap-2 text-base text-foreground cursor-pointer">
              <Checkbox checked={fullTank} onCheckedChange={(v) => setFullTank(v === true)} />
              Full tank
            </label>
            <label className="flex items-center gap-2 text-base text-foreground cursor-pointer">
              <Checkbox checked={missed} onCheckedChange={(v) => setMissed(v === true)} />
              Missed a fill-up before this one
            </label>
            {editing && (
              <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={clearForm}>
                Cancel
              </Button>
            )}
            <Button type="submit" size="sm" className="h-8 text-xs" disabled={isPending}>
              {isPending ? "Saving" : editing ? "Save changes" : "Save fill-up"}
            </Button>
          </div>
        </div>
      </form>

      <div className="space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-border">
          <h2 className="text-lg font-semibold text-foreground">Fill-ups</h2>
          <span className="text-xs font-mono text-muted-foreground">{vehicle.fuel_entries.length} items</span>
        </div>
        {vehicle.fuel_entries.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
            No fill-ups yet
          </div>
        ) : (
          <div className="rounded-lg border border-border divide-y divide-border bg-card">
            <AnimatePresence initial={false} mode="popLayout">
            {vehicle.fuel_entries.map((f) => {
              const reading = stats.consumption.get(f.id);
              return (
                <motion.div key={f.id} {...rowMotion} className="flex items-center gap-4 px-4 py-2.5 text-xs">
                  <span className="font-mono text-muted-foreground w-24 flex-shrink-0">{formatISO(f.date)}</span>
                  <span className="font-mono text-foreground w-24 flex-shrink-0">{units.distance(f.mileage)}</span>
                  <span className="font-mono text-foreground w-20 flex-shrink-0">{units.volume(f.volume_ml)}</span>
                  <span className="font-mono text-foreground w-20 flex-shrink-0">{units.money(f.cost_milli)}</span>
                  <span className="font-mono text-muted-foreground w-24 flex-shrink-0">{units.unitPrice(f.cost_milli, f.volume_ml)}</span>
                  <span className="font-mono text-foreground flex-1 min-w-0 truncate">
                    {[reading != null ? units.consumption(reading) : f.full_tank ? null : "Partial fill", f.missed_previous ? "after a missed fill-up" : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  {f.station && <span className="text-muted-foreground truncate max-w-40">{f.station}</span>}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-foreground flex-shrink-0"
                    onClick={() => startEdit(f)}
                    aria-label={`Edit fill-up of ${formatISO(f.date)}`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-destructive flex-shrink-0"
                        disabled={isDeleting}
                        aria-label={`Delete fill-up of ${formatISO(f.date)}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent className="text-xs">
                      <AlertDialogHeader>
                        <AlertDialogTitle className="text-base font-medium">Delete this fill-up?</AlertDialogTitle>
                        <AlertDialogDescription className="text-xs text-muted-foreground">
                          {units.volume(f.volume_ml)} on {formatISO(f.date)} will be removed on every synced device.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter className="pt-3">
                        <AlertDialogCancel className="h-8 text-xs">Cancel</AlertDialogCancel>
                        <AlertDialogAction className="h-8 text-xs" onClick={() => {
                            if (editing?.id === f.id) clearForm();
                            deleteEntry({ entryId: f.id, vehicleId: vehicle.id });
                          }}>
                          Delete
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </motion.div>
              );
            })}
            </AnimatePresence>
          </div>
        )}
      </div>
    </div>
  );
}
