// The year in review on the Stats tab: one calendar year next to the year before, with a year switcher.
// Same figures and words as the phone card (core maintenance/year.ts).
import { useMemo, useState } from "react";
import { changeFromLastYear, parseISO, summariseYear, todayISO } from "@carbaddie/core";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { VehicleRead } from "../types";
import { useUnits } from "../hooks/useUnits";
import { RollingNumber } from "./RollingNumber";
import { Button } from "@/components/ui/button";

/** Between one row of the panel starting to roll and the next. */
const ROW_STAGGER = 120;

export function YearInReview({ vehicle }: { vehicle: VehicleRead }) {
  const units = useUnits();
  const thisYear = parseISO(todayISO())?.y ?? new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const y = useMemo(() => summariseYear(vehicle, year, thisYear), [vehicle, year, thisYear]);
  const i = y.years.indexOf(year);
  const older = y.years[i + 1];
  const newer = i > 0 ? y.years[i - 1] : undefined;
  const spentChange = changeFromLastYear(y.spent_cents, y.last_year_spent_cents);
  const fuelChange = changeFromLastYear(y.fuel_spent_cents, y.last_year_fuel_spent_cents);
  const rows: [string, string, string?][] = [
    ["Visits", String(y.visits)],
    ["Driven", y.distance_km != null ? units.distance(y.distance_km) : "Not known"],
    ["Maintenance", y.maintenance_per_km_cents != null ? units.perThousand(y.maintenance_per_km_cents) : "Not known"],
    ["Average consumption", y.average_l_per_100km != null ? units.consumption(y.average_l_per_100km) : "Not yet"],
    ["Most spent on", y.top_service ? units.money(y.top_service.total_cents) : "Nothing yet", y.top_service?.name],
  ];

  return (
    <section className="rounded-lg border border-border bg-card p-4" aria-label={`Year in review, ${year}`}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Year in review</h2>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Earlier year" disabled={older === undefined} onClick={() => older !== undefined && setYear(older)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <RollingNumber text={String(year)} className="w-12 justify-center font-mono text-base font-medium text-foreground" />
          <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Later year" disabled={newer === undefined} onClick={() => newer !== undefined && setYear(newer)}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1fr_1.4fr]">
        <div>
          <p className="text-sm text-foreground-secondary">Total spent</p>
          <RollingNumber text={units.money(y.spent_cents)} className="mt-0.5 font-mono text-2xl font-semibold text-foreground" />
          <RollingNumber text={spentChange ?? "Nothing to compare with yet"} className="mt-0.5 flex text-sm text-foreground-secondary" />
        </div>
        <div>
          <p className="text-sm text-foreground-secondary">Fuel spent</p>
          <RollingNumber text={units.money(y.fuel_spent_cents)} className="mt-0.5 font-mono text-2xl font-semibold text-foreground" />
          <RollingNumber text={fuelChange ?? (y.fuel_volume_ml ? units.volume(y.fuel_volume_ml) : "No fill-ups")} className="mt-0.5 flex text-sm text-foreground-secondary" />
        </div>
        <dl className="divide-y divide-border/60 text-xs">
          {/* Changing the year rolls every figure top to bottom: the big two together, then each row
              ROW_STAGGER later, none waiting for the one before (as on the phone) */}
          {rows.map(([label, value, name], k) => (
            <div key={label} className="flex items-center justify-between gap-3 py-1.5">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="flex min-w-0 items-center font-mono font-medium text-foreground">
                {name && <span className="truncate">{name} ·&nbsp;</span>}
                <RollingNumber text={value} delay={ROW_STAGGER * (k + 1)} />
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
