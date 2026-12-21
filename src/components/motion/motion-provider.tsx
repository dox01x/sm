"use client";

import * as React from "react";
import { LazyMotion, MotionConfig, domMax } from "framer-motion";
import { DURATIONS, EASE_SOFT } from "./tokens";

export interface MotionProviderProps {
  children: React.ReactNode;
}

/**
 * Global Framer Motion configuration wrapper enforcing user reduced-motion
 * preferences, synchronous domMax features (required for LayoutGroup/layoutId
 * without async dynamic-import failure modes), and calm default easing.
 */
export function MotionProvider({ children }: MotionProviderProps) {
  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig
        reducedMotion="user"
        transition={{ ease: EASE_SOFT, duration: DURATIONS.panel }}
      >
        {children}
      </MotionConfig>
    </LazyMotion>
  );
}
