// The favourite star, as on the phone (apps/mobile/components/StarButton.tsx): filled in the accent
// when the vehicle is on the deck, an outline when not; starring pops it. The change shows at once
// (useSetFavorite updates the list before the write).
import { motion } from "motion/react";
import { Star } from "lucide-react";
import { useSetFavorite } from "../api";
import { cn } from "@/lib/utils";

export function StarButton({ vehicle, className }: { vehicle: { id: string; make: string; model: string; is_favorite?: boolean | null }; className?: string }) {
  const setFavorite = useSetFavorite();
  const on = vehicle.is_favorite === true;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={`Favourite, ${vehicle.make} ${vehicle.model}`}
      title={on ? "On the deck: click to take it off" : "Click to put it on the deck"}
      onClick={(e) => {
        e.stopPropagation();
        setFavorite.mutate({ id: vehicle.id, favorite: !on });
      }}
      className={cn(
        "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-[color,background-color,scale] duration-150 hover:bg-accent/60 hover:text-foreground active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        on && "text-brand-accent hover:text-brand-accent",
        className,
      )}
    >
      <motion.span
        key={on ? "on" : "off"}
        initial={on ? { scale: 0.6 } : false}
        animate={{ scale: 1 }}
        transition={{ type: "spring", stiffness: 520, damping: 14 }}
        className="inline-flex"
      >
        <Star className="h-4 w-4" fill={on ? "currentColor" : "none"} strokeWidth={1.8} />
      </motion.span>
    </button>
  );
}
