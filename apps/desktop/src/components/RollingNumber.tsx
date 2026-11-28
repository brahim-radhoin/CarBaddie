// A figure whose digits roll to their new value instead of jumping (each about 100 ms after the one to
// its right), as on the phone. Nothing moves on first show; reduce motion stops it (index.css). `delay` holds
// the whole figure back (a panel's figures roll top to bottom, without waiting for each other). Only the
// numbers are lined up, from the right (core splitFigure): a new leading digit drops in from above on its turn
// in the cascade, and one that goes slides down, fades and folds its width away on its turn.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ROLL_STAGGER_MS, rollDelays, splitFigure } from "@carbaddie/core";
import { cn } from "@/lib/utils";

const DIGITS = "0123456789";
const ROLL_MS = 420;

type Leaver = { key: string; char: string; delay: number };

/** How long after it comes into view a changed figure waits before rolling. */
const ARRIVE_MS = 150;

export function RollingNumber({ text: next, className, delay = 0 }: { text: string; className?: string; delay?: number }) {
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
  // Worked out once per change of text: each digit's delay (core rollDelays over the numbers), which are
  // new (they drop in) and which left (they slide out), all on their turn.
  const last = useRef({ text, delays: [] as number[], fresh: 0, changes: 0 });
  const [leavers, setLeavers] = useState<Leaver[]>([]);
  if (last.current.text !== text) {
    const before = [...splitFigure(last.current.text)[1]];
    const after = [...splitFigure(text)[1]];
    const delays = rollDelays(before.join(""), after.join(""));
    const fresh = before.length > 0 ? Math.max(0, after.length - before.length) : 0;
    for (let i = fresh - 1; i >= 0; i--) if (!DIGITS.includes(after[i])) delays[i] = delays[i + 1] ?? 0;
    const changes = last.current.changes + 1;
    if (shown && after.length > 0 && before.length > after.length) {
      const turn = delays.reduce((m, d) => Math.max(m, d), -ROLL_STAGGER_MS) + ROLL_STAGGER_MS;
      const gone = before.slice(0, before.length - after.length).map((char, j, all) => ({
        key: `x${changes}-${j}`,
        char,
        delay: turn + ROLL_STAGGER_MS * (all.length - 1 - j),
      }));
      setLeavers((l) => [...gone, ...l]);
    }
    last.current = { text, delays, fresh, changes };
  }
  const { delays, fresh } = last.current;
  const [head, number, tail] = splitFigure(text);
  const digits = [...number];
  return (
    <span ref={ref} className={cn("inline-flex tabular-nums", className)} aria-label={text} role="text">
      {[...head].map((c, i) => <span key={`h${i}`} aria-hidden="true">{c}</span>)}
      {leavers.map((l) => (
        <Leaving key={l.key} char={l.char} delay={delay + l.delay} onDone={() => setLeavers((x) => x.filter((y) => y.key !== l.key))} />
      ))}
      {digits.map((c, i) => {
        const wait = delay + (delays[i] ?? 0);
        const enter = shown && i < fresh;
        const place = digits.length - i;
        return (
          <Arriving key={`${DIGITS.includes(c) ? "d" : "s"}${place}`} enter={enter} delay={wait}>
            {DIGITS.includes(c) ? <Digit digit={Number(c)} delay={wait} animate={shown} /> : <span aria-hidden="true">{c}</span>}
          </Arriving>
        );
      })}
      {[...tail].map((c, i) => <span key={`t${i}`} aria-hidden="true">{c}</span>)}
    </span>
  );
}

/** A character new to the figure: drops one row from above and fades in, on its turn. Still otherwise. */
function Arriving({ enter, delay, children }: { enter: boolean; delay: number; children: ReactNode }) {
  const [entering] = useState(enter);
  const [landed, setLanded] = useState(!enter);
  useEffect(() => {
    if (!entering) return;
    const t = requestAnimationFrame(() => requestAnimationFrame(() => setLanded(true)));
    return () => cancelAnimationFrame(t);
  }, [entering]);
  if (!entering) return <>{children}</>;
  return (
    <span
      className="inline-block"
      style={{
        opacity: landed ? 1 : 0,
        transform: landed ? "none" : "translateY(-100%)",
        transition: landed ? `opacity ${ROLL_MS}ms cubic-bezier(0.22, 1, 0.36, 1) ${delay}ms, transform ${ROLL_MS}ms cubic-bezier(0.22, 1, 0.36, 1) ${delay}ms` : "none",
      }}
    >
      {children}
    </span>
  );
}

/** A character the figure lost: slides down and fades on its turn, folding its width away, then goes. */
function Leaving({ char, delay, onDone }: { char: string; delay: number; onDone: () => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  const [going, setGoing] = useState(false);
  useEffect(() => {
    setWidth(ref.current?.offsetWidth ?? 0);
    const t = requestAnimationFrame(() => requestAnimationFrame(() => setGoing(true)));
    // Gone by time, not transitionend: under reduce motion there is no transition to end.
    const done = setTimeout(onDone, delay + ROLL_MS + 50);
    return () => {
      cancelAnimationFrame(t);
      clearTimeout(done);
    };
    // Once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const ease = `${ROLL_MS}ms cubic-bezier(0.55, 0, 1, 0.45) ${delay}ms`;
  return (
    <span
      ref={ref}
      aria-hidden="true"
      className="inline-block overflow-hidden"
      style={{
        width: width == null ? undefined : going ? 0 : width,
        opacity: going ? 0 : 1,
        transform: going ? "translateY(100%)" : "none",
        transition: going ? `width ${ease}, opacity ${ease}, transform ${ease}` : "none",
      }}
    >
      {char}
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
