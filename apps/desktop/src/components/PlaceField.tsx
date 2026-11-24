// A garage or fuel station: type a new one, or click one used before. Saved names show as chips
// under the field (the most used first, filtered as you type), as on the phone.
import { matchPlaces } from "@carbaddie/core";
import { usePlaces } from "../api";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function PlaceField({
  id,
  kind,
  value,
  onChange,
  placeholder,
  className,
}: {
  id: string;
  kind: "garage" | "station";
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const { data: places = [] } = usePlaces(kind);
  const offered = matchPlaces(places, value);
  return (
    <div>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={className} autoComplete="off" />
      {offered.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1.5" aria-label={kind === "garage" ? "Garages used before" : "Stations used before"}>
          {offered.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => onChange(name)}
              className={cn(
                "max-w-48 truncate rounded-full border border-border bg-secondary/60 px-2.5 py-0.5 text-base text-foreground",
                "transition-[background-color,scale] duration-150 hover:bg-secondary active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              )}
            >
              {name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
