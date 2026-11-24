// Choosing a service type: a field that opens a list grouped by part of the vehicle, with a search that
// matches the part too ("brakes" lists everything in Wheels and brakes), as on the phone. Arrow keys move,
// Enter picks, Escape closes.
import { useMemo, useRef, useState } from "react";
import { searchServiceTypes } from "@carbaddie/core";
import { Check, ChevronDown, Search } from "lucide-react";
import type { ServiceTypeRead } from "../types";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export function ServiceTypePicker({
  id,
  value,
  serviceTypes,
  onChange,
  placeholder = "Select service type",
  invalid = false,
}: {
  id?: string;
  value: string;
  serviceTypes: ServiceTypeRead[];
  onChange: (id: string) => void;
  placeholder?: string;
  invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const groups = useMemo(() => searchServiceTypes(serviceTypes, query), [serviceTypes, query]);
  const flat = useMemo(() => groups.flatMap((g) => g.types), [groups]);
  const current = serviceTypes.find((t) => t.id === value);
  const flatAll = useMemo(() => searchServiceTypes(serviceTypes, "").flatMap((g) => g.types), [serviceTypes]);

  const choose = (typeId: string) => {
    onChange(typeId);
    setOpen(false);
    setQuery("");
  };
  const move = (step: number) => {
    const next = Math.max(0, Math.min(flat.length - 1, active + step));
    setActive(next);
    listRef.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: "nearest" });
  };

  let index = -1;
  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); setQuery(""); if (o) setActive(Math.max(0, flatAll.findIndex((t) => t.id === value))); }}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid}
          className={cn(
            "flex h-8 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 text-left text-base",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            !current && "text-muted-foreground",
            invalid && "border-destructive",
          )}
        >
          <span className="truncate">{current ? current.name : placeholder}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] min-w-72 p-0">
        <div className="flex items-center gap-2 border-b border-border px-3">
          <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <input
            autoFocus
            value={query}
            onChange={(e) => { setQuery(e.target.value); setActive(0); }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); move(1); }
              else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
              else if (e.key === "Enter" && flat[active]) { e.preventDefault(); choose(flat[active].id); }
            }}
            placeholder="Search by name or part"
            aria-label="Search service types by name or part of the vehicle"
            className="h-9 w-full bg-transparent text-xs outline-none placeholder:text-muted-foreground"
          />
        </div>
        <div ref={listRef} role="listbox" className="max-h-72 overflow-y-auto p-1">
          {groups.length === 0 && <p className="px-2 py-6 text-center text-sm text-foreground-secondary">Nothing matches</p>}
          {groups.map((g) => (
            <div key={g.zone} role="group" aria-label={g.label}>
              <p className="px-2 pb-1 pt-2 text-sm font-medium text-foreground-secondary">{g.label}</p>
              {g.types.map((t) => {
                index++;
                const i = index;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="option"
                    aria-selected={t.id === value}
                    data-index={i}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => choose(t.id)}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-left text-base text-foreground",
                      i === active && "bg-accent",
                    )}
                  >
                    <span className="truncate">{t.name}</span>
                    {t.id === value && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
