// The app's motion vocabulary, so every animation moves the same way.
// - Press: the finger lands → shrink fast (timing, no lag); it lifts → spring back with a little life.
// - Sheets: rise on a critically damped spring (no bounce past the top), leave faster than they came.
// - Everything is interruptible (shared values pick up from where they are), runs on the UI thread,
//   and becomes a plain fade or nothing under the system's reduce-motion setting.
import { Easing, FadeIn, FadeOut, LinearTransition } from "react-native-reanimated";

/**
 * A spring described the way Apple does (WWDC23 "Animate with springs"): how long it takes to feel
 * settled, and how much it bounces (0 = no overshoot, Apple's "smooth"; 0.15 "snappy"; 0.3 "bouncy").
 * Mass 1, stiffness (2π / duration)², damping (1 − bounce) · 4π / duration: bounce 0 is critically damped.
 */
export function appleSpring(durationS: number, bounce = 0) {
  const stiffness = (2 * Math.PI / durationS) ** 2;
  const damping = ((1 - bounce) * 4 * Math.PI) / durationS;
  return { mass: 1, stiffness, damping } as const;
}

export const PRESS_IN = { duration: 80, easing: Easing.out(Easing.quad) } as const;
export const PRESS_OUT = { damping: 15, stiffness: 300, mass: 0.6 } as const;
/** How far a pressed control shrinks. */
export const PRESS_SCALE = 0.95;

export const SHEET_OPEN = { damping: 30, stiffness: 320, mass: 1, overshootClamping: true } as const;
export const SHEET_CLOSE = { duration: 220, easing: Easing.in(Easing.cubic) } as const;
export const SHEET_SNAP_BACK = { damping: 26, stiffness: 380 } as const;
export const FADE = { duration: 160, easing: Easing.out(Easing.quad) } as const;

/** Selection indicators (tabs, segmented controls). */
export const INDICATOR = { damping: 24, stiffness: 340, mass: 0.7 } as const;

// Rows of a list: an added row fades in, a removed one fades out, and the others glide into their
// new places instead of jumping, on Apple's smooth spring (no bounce: a list that wobbles after a filter
// change is harder to read). Wrap lists in <LayoutAnimationConfig skipEntering> so a screen
// opening doesn't fade every row in. Reanimated turns these off under reduce motion.
export const ROW_ENTER = FadeIn.duration(200);
export const ROW_EXIT = FadeOut.duration(140);
const ROW_SPRING = appleSpring(0.4);
export const ROW_LAYOUT = LinearTransition.springify().mass(ROW_SPRING.mass).stiffness(ROW_SPRING.stiffness).damping(ROW_SPRING.damping);

// Every scroll view and list sets overScrollMode="never" (Android only). React Native's Android fling
// (ReactScrollView.kt, 0.88) allows an overshoot and clamps it at the bottom but not at the top or start:
// a fling to the top could stop a few pixels low, then jump up at the next touch (seen in Settings and at
// the start of the deck). Without overscroll there is nothing to leave behind. Pull to sync is unaffected
// (RefreshControl wraps the view on Android).
