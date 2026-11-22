// The app's motion vocabulary, so every animation moves the same way.
// - Press: the finger lands → shrink fast (timing, no lag); it lifts → spring back with a little life.
// - Sheets: rise on a critically damped spring (no bounce past the top), leave faster than they came.
// - Everything is interruptible (shared values pick up from where they are), runs on the UI thread,
//   and becomes a plain fade or nothing under the system's reduce-motion setting.
import { Easing, FadeIn, FadeOut, LinearTransition } from "react-native-reanimated";

export const PRESS_IN = { duration: 80, easing: Easing.out(Easing.quad) } as const;
export const PRESS_OUT = { damping: 15, stiffness: 300, mass: 0.6 } as const;
/** How far a pressed control shrinks. */
export const PRESS_SCALE = 0.97;

export const SHEET_OPEN = { damping: 30, stiffness: 320, mass: 1, overshootClamping: true } as const;
export const SHEET_CLOSE = { duration: 220, easing: Easing.in(Easing.cubic) } as const;
export const SHEET_SNAP_BACK = { damping: 26, stiffness: 380 } as const;
export const FADE = { duration: 160, easing: Easing.out(Easing.quad) } as const;

/** Selection indicators (tabs, segmented controls). */
export const INDICATOR = { damping: 24, stiffness: 340, mass: 0.7 } as const;

// Rows of a list: an added row fades in, a removed one fades out, and the others glide into their
// new places instead of jumping. Wrap lists in <LayoutAnimationConfig skipEntering> so a screen
// opening doesn't fade every row in. Reanimated turns these off under reduce motion.
export const ROW_ENTER = FadeIn.duration(200);
export const ROW_EXIT = FadeOut.duration(140);
export const ROW_LAYOUT = LinearTransition.springify().damping(26).stiffness(320);
