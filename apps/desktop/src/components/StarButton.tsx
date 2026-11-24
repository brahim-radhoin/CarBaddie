// The favourite star, as on the phone (apps/mobile/components/StarButton.tsx): filled in the accent
// when the vehicle is on the deck, an outline when not; starring pops it. The change shows at once
// (useSetFavorite updates the list before the write). Starring also bursts six dots out of it, from the
// click, and saves once they have flown (about 380 ms): a starred row leaves the other vehicles list at
// once, which used to take the burst with it.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Star } from "lucide-react";
import { useSetFavorite } from "../api";
import { cn } from "@/lib/utils";

const DOTS = [0, 1, 2, 3, 4, 5].map((i) => (i * Math.PI) / 3 - Math.PI / 2);

export function StarButton({ vehicle, className }: { vehicle: { id: string; make: string; model: string; is_favorite?: boolean | null }; className?: string }) {
  const setFavorite = useSetFavorite();
  const reduce = useReducedMotion();
  const saved = vehicle.is_favorite === true;
  const [starring, setStarring] = useState(false);
  const on = saved || starring;
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (saved) setStarring(false);
  }, [saved]);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={`Favourite, ${vehicle.make} ${vehicle.model}`}
      title={on ? "On the deck: click to take it off" : "Click to put it on the deck"}
      onClick={(e) => {
        e.stopPropagation();
        if (on) {
          clearTimeout(timer.current);
          setStarring(false);
          if (saved) setFavorite.mutate({ id: vehicle.id, favorite: false });
        } else if (reduce) {
          setFavorite.mutate({ id: vehicle.id, favorite: true });
        } else {
          setStarring(true);
          timer.current = setTimeout(() => setFavorite.mutate({ id: vehicle.id, favorite: true }), 380);
        }
      }}
      className={cn(
        "relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-[color,background-color,scale] duration-150 hover:bg-accent/60 hover:text-foreground active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        on && "text-brand-accent hover:text-brand-accent",
        className,
      )}
    >
      {/* initial={false}: a star already on when the page opens doesn't burst */}
      <AnimatePresence initial={false}>
        {on && (
          <motion.span key="burst" className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true" exit={{ opacity: 0 }}>
            {DOTS.map((a) => (
              <motion.span
                key={a}
                className="absolute h-1 w-1 rounded-full bg-brand-accent"
                initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                animate={{ x: Math.cos(a) * 14, y: Math.sin(a) * 14, opacity: 0, scale: 0.5 }}
                transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
              />
            ))}
          </motion.span>
        )}
      </AnimatePresence>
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
