"use client";

import * as React from "react";
import { MotionConfig } from "framer-motion";
import { DURATIONS, EASE_SOFT } from "./tokens";

export interface MotionProviderProps {
  children: React.ReactNode;
}

/**
 * Global Framer Motion configuration wrapper enforcing user reduced-motion
 * preferences and calm default easing across the application.
 */
export function MotionProvider({ children }: MotionProviderProps) {
  return (
    <MotionConfig
      reducedMotion="user"
      transition={{ ease: EASE_SOFT, duration: DURATIONS.panel }}
    >
      {children}
    </MotionConfig>
  );
}
