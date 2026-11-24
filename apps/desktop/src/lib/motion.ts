// Rows of a list (fill-ups, odometer readings, the garage order): an added row fades in, a removed
// one fades out while the rest glide into place, and a moved row glides to its new slot. Same
// feel as the phone (apps/mobile/src/motion.ts). Use inside <AnimatePresence initial={false}
// mode="popLayout">. MotionConfig in main.tsx turns movement off under reduce motion.
export const OUT_CURVE = [0.22, 1, 0.36, 1] as const;
export const IN_CURVE = [0.4, 0, 1, 1] as const;

export const rowMotion = {
  layout: "position",
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0, transition: { duration: 0.12, ease: IN_CURVE } },
  // Apple's smooth spring (duration and bounce, no overshoot), as on the phone (appleSpring there).
  transition: { type: "spring", visualDuration: 0.4, bounce: 0, opacity: { duration: 0.18, ease: OUT_CURVE } },
} as const;
