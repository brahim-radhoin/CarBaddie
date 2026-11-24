// A figure whose digits roll to their new value instead of jumping (each about 100 ms after the one to
// its right), as on the phone. Nothing moves on first show; reduce motion stops it (index.css).
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const DIGITS = "0123456789";

export function RollingNumber({ text, className }: { text: string; className?: string }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const t = requestAnimationFrame(() => setShown(true)); // first paint without movement
    return () => cancelAnimationFrame(t);
  }, []);
  const chars = [...text];
  const digitCount = chars.filter((c) => DIGITS.includes(c)).length;
  let seen = 0;
  return (
    <span className={cn("inline-flex tabular-nums", className)} aria-label={text} role="text">
      {chars.map((c, i) => {
        if (!DIGITS.includes(c)) return <span key={`s${i}`} aria-hidden="true">{c}</span>;
        const fromRight = digitCount - 1 - seen++;
        return <Digit key={`d${i}-${chars.length}`} digit={Number(c)} delay={fromRight * 100} animate={shown} />;
      })}
    </span>
  );
}

// At rest the digit is plain text, like the characters around it: a translated strip is snapped to whole
// pixels and can sit a pixel off their line. The strip is there only while rolling.
function Digit({ digit, delay, animate }: { digit: number; delay: number; animate: boolean }) {
  const [from, setFrom] = useState<number | null>(null);
  const [to, setTo] = useState(digit);
  const prev = useRef(digit);
  useEffect(() => {
    if (prev.current === digit) return;
    const old = prev.current;
    prev.current = digit;
    if (!animate) {
      setFrom(null);
      return;
    }
    // Mount the strip on the old digit, then move it to the new one on the next frame.
    setFrom(old);
    setTo(old);
    const t = requestAnimationFrame(() => requestAnimationFrame(() => setTo(digit)));
    return () => cancelAnimationFrame(t);
  }, [digit, animate]);
  const rolling = from !== null;
  return (
    <span aria-hidden="true" className="relative inline-block h-[1lh] overflow-hidden">
      <span className={rolling ? "invisible" : undefined}>{digit}</span>
      {rolling && (
        <span
          className="absolute inset-x-0 top-0 flex flex-col"
          style={{
            transform: `translateY(-${to * 10}%)`,
            transition: to === from ? "none" : `transform 420ms cubic-bezier(0.22, 1, 0.36, 1) ${delay}ms`,
          }}
          onTransitionEnd={() => setFrom(null)}
        >
          {[...DIGITS].map((d) => (
            <span key={d} className="h-[1lh] text-center">{d}</span>
          ))}
        </span>
      )}
    </span>
  );
}
