// Settings: one price per fuel type, shared by every vehicle on that type (synced), as on the phone.
// Saved when the field is left; an empty field forgets the price.
import { useEffect, useState } from "react";
import { FUEL_TYPES } from "@carbaddie/core";
import { useFuelPrices, useOldFuelPrice, useSetFuelPrice, useSetOldFuelPrice } from "../api";
import { useUnits } from "../hooks/useUnits";
import { Input } from "@/components/ui/input";

export function FuelPrices() {
  const units = useUnits();
  const { data: prices = {} } = useFuelPrices();
  const setPrice = useSetFuelPrice();
  const { data: oldPrice = null } = useOldFuelPrice();
  const setOldPrice = useSetOldFuelPrice();
  return (
    <div className="divide-y divide-border/60">
      {FUEL_TYPES.map((t) => (
        <PriceRow
          key={t.id}
          id={`fuel_price_${t.id}`}
          label={t.label}
          stored={prices[t.id] ?? null}
          unitLabel={`${units.currency}/${units.volumeLabel}`}
          toInput={units.fuelPriceInput}
          parse={units.parseFuelPrice}
          onSave={(price) => setPrice.mutate({ fuelType: t.id, price })}
        />
      ))}
      {/* The single price from before fuel types, as on the phone: shown while it exists, to correct or clear */}
      {oldPrice !== null && (
        <div>
          <PriceRow
            id="fuel_price_old"
            label="Old price"
            stored={oldPrice}
            unitLabel={`${units.currency}/${units.volumeLabel}`}
            toInput={units.fuelPriceInput}
            parse={units.parseFuelPrice}
            onSave={(price) => setOldPrice.mutate(price)}
          />
          <p className="pb-2 text-sm text-foreground-secondary">
            From before fuel types. A type without its own price starts from it; clear it if it's wrong
          </p>
        </div>
      )}
    </div>
  );
}

function PriceRow({
  id, label, stored, unitLabel, toInput, parse, onSave,
}: {
  id: string;
  label: string;
  stored: number | null;
  unitLabel: string;
  toInput: (micro: number | null) => string;
  parse: (typed: string) => number | null;
  onSave: (price: number | null) => void;
}) {
  const [text, setText] = useState(toInput(stored));
  useEffect(() => setText(toInput(stored)), [stored, toInput]);
  const commit = () => {
    if (!text.trim()) return void (stored !== null && onSave(null));
    const price = parse(text);
    if (price === null) return setText(toInput(stored)); // not a price: put back what was there
    if (price !== stored) onSave(price);
  };
  return (
    <div className="flex items-center gap-3 py-2">
      <label htmlFor={id} className="flex-1 text-base text-foreground">{label}</label>
      <Input
        id={id}
        inputMode="decimal"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        placeholder="Not set"
        className="h-8 w-28 bg-background text-right font-mono text-base"
      />
      <span className="w-16 text-xs text-muted-foreground">{unitLabel}</span>
    </div>
  );
}
