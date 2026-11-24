// A row of chips that narrows a list (the Overview filters), as on the phone (components/FilterChips.tsx).
// Lighter than the view switcher above it on purpose: that chooses what you look at, these refine it.
// The chosen chip is marked with the accent (selection); arrow keys move between chips.
import { useRef, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";

export function FilterChips<K extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly { value: K; label: string }[];
  value: K;
  onChange: (value: K) => void;
  /** What the chips choose, for screen readers ("Show"). */
  label: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const move = (e: KeyboardEvent, i: number) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (i + step + options.length) % options.length;
    onChange(options[next].value);
    refs.current[next]?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-2">
      {options.map((o, i) => {
        const chosen = o.value === value;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={chosen}
            tabIndex={i === index ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => move(e, i)}
            className={cn(
              "h-8 rounded-full border px-3.5 text-sm font-medium transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.95]",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent/50",
              chosen
                ? "border-brand-accent bg-muted text-foreground"
                : "border-border bg-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
