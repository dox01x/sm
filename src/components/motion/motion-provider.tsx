"use client";

import * as React from "react";
import { LazyMotion, MotionConfig } from "framer-motion";
import { DURATIONS, EASE_SOFT } from "./tokens";

export interface MotionProviderProps {
  children: React.ReactNode;
}

const loadMotionFeatures = () =>
  import("framer-motion").then((res) => res.domMax);

/**
 * Global Framer Motion configuration wrapper enforcing user reduced-motion
 * preferences, lazy-loaded domMax features, and calm default easing.
 */
export function MotionProvider({ children }: MotionProviderProps) {
  return (
    <LazyMotion features={loadMotionFeatures} strict>
      <MotionConfig
        reducedMotion="user"
        transition={{ ease: EASE_SOFT, duration: DURATIONS.panel }}
      >
        {children}
      </MotionConfig>
    </LazyMotion>
  );
}
