/**
 * Centralized, eye-comfortable motion tokens.
 * All animations are strictly GPU-composited (transform and opacity only).
 */
export const EASE_SOFT = [0.22, 1, 0.36, 1] as const;

export const EASE_INSET = [0.32, 0.72, 0, 1] as const;

export const SPRING_GENTLE = {
  type: "spring",
  stiffness: 280,
  damping: 28,
} as const;

export const SPRING_SNAPPY = {
  type: "spring",
  stiffness: 420,
  damping: 36,
} as const;

export const DURATIONS = {
  micro: 0.16,
  panel: 0.24,
  page: 0.24,
} as const;

export const STAGGER_DELAY = 0.035;
