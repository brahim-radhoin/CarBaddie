// "Draw the win", as on the phone (apps/mobile/components/SuccessTick.tsx): after a visit or fill-up is
// saved, a circle draws itself (280 ms), then the tick (190 ms), it holds a moment and fades. Mounted
// once in main.tsx so it outlives the form that closes. Under reduce motion it appears drawn.
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { IN_CURVE, OUT_CURVE } from "@/lib/motion";

let show: (() => void) | null = null;
/** Play the tick (a no-op if the host isn't mounted). */
export function showSuccess() {
  show?.();
}

export function SuccessTickHost() {
  const [run, setRun] = useState(0);
  // pathLength isn't a transform, so MotionConfig doesn't still it: under reduce motion it starts drawn.
  const reduce = useReducedMotion();
  const drawn = reduce ? 1 : 0;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    show = () => {
      setRun((n) => n + 1);
      clearTimeout(timer);
      timer = setTimeout(() => setRun(0), 950);
    };
    return () => {
      show = null;
      clearTimeout(timer);
    };
  }, []);

  return (
    <div className="pointer-events-none fixed inset-0 z-[100] flex items-start justify-center pt-[34vh]" role="status" aria-live="polite">
      <AnimatePresence>
        {run > 0 && (
          <motion.div
            key={run}
            className="rounded-[28px] border border-border bg-card p-3.5 shadow-lg"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1, transition: { duration: 0.28, ease: OUT_CURVE } }}
            exit={{ opacity: 0, transition: { duration: 0.18, ease: IN_CURVE } }}
          >
            <span className="sr-only">Saved</span>
            <svg width="72" height="72" viewBox="0 0 72 72" fill="none" aria-hidden="true">
              <motion.circle
                cx="36"
                cy="36"
                r="30"
                stroke="var(--ok)"
                strokeWidth="3"
                strokeLinecap="round"
                transform="rotate(-90 36 36)"
                initial={{ pathLength: drawn }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.28, ease: OUT_CURVE }}
              />
              <motion.path
                d="M24 37 L32 45 L48 28"
                stroke="var(--ok)"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={{ pathLength: drawn }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.19, delay: 0.28, ease: OUT_CURVE }}
              />
            </svg>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
