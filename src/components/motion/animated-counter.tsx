"use client";

import * as React from "react";
import {
  CountUp,
  type CountUpProps,
  type DigitEffect,
} from "./count-up";

export type AnimatedCounterProps = Omit<CountUpProps, "to"> & {
  to?: number;
  value?: number;
};

/**
 * Animated numeric counter backed by the zero-rerender motionValue pipeline.
 * Accepts either `to` or `value` for ergonomic usage and respects reduced-motion preferences.
 */
export function AnimatedCounter({
  to,
  value,
  ...props
}: AnimatedCounterProps) {
  return <CountUp to={to ?? value ?? 0} {...props} />;
}

export { CountUp, type CountUpProps, type DigitEffect };
export default AnimatedCounter;
