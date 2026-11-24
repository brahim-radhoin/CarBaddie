// A wrong entry shakes side to side once (about 300 ms), the same head shake as the phone
// (apps/mobile/components/FieldError.tsx), and focus moves to the first wrong field.
// Fields count as wrong when they carry `aria-invalid="true"` or the destructive border.
// Nothing moves under reduce motion; focus still moves.
const FRAMES = [0, -8, 8, -6, 6, -3, 0].map((x) => ({ transform: `translateX(${x}px)` }));

export function shakeInvalid(root: HTMLElement | null) {
  requestAnimationFrame(() => {
    if (!root) return;
    const wrong = Array.from(root.querySelectorAll<HTMLElement>('[aria-invalid="true"], .border-destructive'));
    if (wrong.length === 0) return;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      for (const el of wrong) el.animate(FRAMES, { duration: 300, easing: "ease-out" });
    }
    wrong[0].focus({ preventScroll: false });
  });
}
