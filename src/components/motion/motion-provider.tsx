"use client";

import * as React from "react";

export interface MotionProviderProps {
  children: React.ReactNode;
}

/**
 * Lightweight motion wrapper. Global animations use native GPU-composited CSS
 * transitions and prefers-reduced-motion media queries with zero runtime JS overhead.
 */
export function MotionProvider({ children }: MotionProviderProps) {
  return <>{children}</>;
}
