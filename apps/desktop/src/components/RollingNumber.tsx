// A figure whose digits roll to their new value instead of jumping (each about 100 ms after the one to
// its right), as on the phone. Nothing moves on first show; reduce motion stops it (index.css).
import { useEffect, useRef, useState } from "react";
import { rollDelays } from "@carbaddie/core";
import { cn } from "@/lib/utils";

const DIGITS = "0123456789";

/** How long after it comes into view a changed figure waits before rolling. */
const ARRIVE_MS = 150;

export function RollingNumber({ text: next, className }: { text: string; className?: string }) {
  // A change made while the figure is out of sight (scrolled away while saving a fill-up further down,
  // or the window hidden) waits: the old figure stays until it is in view, then it rolls.
  const ref = useRef<HTMLSpanElement>(null);
  const [inView, setInView] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let onScreen = true;
    const update = () => setInView(onScreen && document.visibilityState === "visible");
    const io = new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting;
      update();
    });
    io.observe(el);
    document.addEventListener("visibilitychange", update);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  const [seen, setSeen] = useState(next);
  const waiting = useRef(false);
  if (!inView && next !== seen) waiting.current = true;
  const text = waiting.current ? seen : next;
  useEffect(() => {
    if (!waiting.current) {
      if (seen !== next) setSeen(next);
      return;
    }
    if (!inView) return;
    const t = setTimeout(() => {
      waiting.current = false;
      setSeen(next);
    }, ARRIVE_MS);
    return () => clearTimeout(t);
  }, [inView, next, seen]);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const t = requestAnimationFrame(() => setShown(true)); // first paint without movement
    return () => cancelAnimationFrame(t);
  }, []);
  // Delays are worked out once per change of text (core rollDelays: only digits that change count).
  const last = useRef({ text, delays: [] as number[] });
  if (last.current.text !== text) last.current = { text, delays: rollDelays(last.current.text, text) };
  const delays = last.current.delays;
  const chars = [...text];
  return (
    <span ref={ref} className={cn("inline-flex tabular-nums", className)} aria-label={text} role="text">
      {chars.map((c, i) => {
        if (!DIGITS.includes(c)) return <span key={`s${i}`} aria-hidden="true">{c}</span>;
        return <Digit key={`d${i}-${chars.length}`} digit={Number(c)} delay={delays[i] ?? 0} animate={shown} />;
      })}
    </span>
  );
}

// At rest the digit is plain text, like the characters around it: a translated strip is snapped to whole
// pixels and can sit a pixel off their line. The strip is there only while rolling. It takes over in the
// same render as the change (from an effect, one frame would show the new digit, then the old one).
function Digit({ digit, delay, animate }: { digit: number; delay: number; animate: boolean }) {
  const [prev, setPrev] = useState(digit);
  // `at` is where the strip points; `moving` once it is transitioning there.
  const [strip, setStrip] = useState<{ at: number; moving: boolean } | null>(null);
  if (digit !== prev) {
    setPrev(digit);
    if (!animate) setStrip(null);
    else if (strip?.moving) setStrip({ at: digit, moving: true }); // mid-roll: carry on to the new digit
    else setStrip({ at: prev, moving: false });
  }
  useEffect(() => {
    if (!strip || strip.moving) return;
    // Mounted on the old digit; move it on the next frame so the transition runs.
    const t = requestAnimationFrame(() => requestAnimationFrame(() => setStrip({ at: digit, moving: true })));
    return () => cancelAnimationFrame(t);
  }, [strip, digit]);
  return (
    <span aria-hidden="true" className="relative inline-block h-[1lh] overflow-hidden">
      <span className={strip ? "invisible" : undefined}>{digit}</span>
      {strip && (
        <span
          className="absolute inset-x-0 top-0 flex flex-col"
          style={{
            transform: `translateY(-${strip.at * 10}%)`,
            transition: strip.moving ? `transform 420ms cubic-bezier(0.22, 1, 0.36, 1) ${delay}ms` : "none",
          }}
          onTransitionEnd={() => setStrip(null)}
        >
          {[...DIGITS].map((d) => (
            <span key={d} className="h-[1lh] text-center">{d}</span>
          ))}
        </span>
      )}
    </span>
  );
}
