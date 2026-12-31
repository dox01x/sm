/**
 * Centralized, eye-comfortable motion & interaction tokens.
 * All animations are strictly GPU-composited (transform, opacity, clip-path, filter).
 * Timing stays strictly inside the Doherty Threshold (< 400ms perceived response).
 */
export const EASE_SOFT = [0.22, 1, 0.36, 1] as const;
export const EASE_EXIT = [0.4, 0, 1, 1] as const;
export const EASE_SPRING_CSS = "cubic-bezier(0.22, 1, 0.36, 1)";

export const SPRING_GENTLE = {
  type: "spring",
  stiffness: 320,
  damping: 30,
} as const;

export const SPRING_RUBBER = {
  maxOffset: 24,
  resistance: 110,
  snapBackMs: 300,
} as const;

export const DURATIONS = {
  instant: 0.09,
  micro: 0.15,
  crossfade: 0.18,
  panel: 0.22,
  page: 0.22,
  confirmPulse: 0.36,
} as const;

export const STAGGER_DELAY = 0.028;
