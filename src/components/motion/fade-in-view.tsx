"use client";

import * as React from "react";

export interface FadeInViewProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  duration?: number;
  yOffset?: number;
  once?: boolean;
}

/**
 * Renders content immediately at rest without scroll-triggered opacity hiding.
 */
export function FadeInView({ children, className }: FadeInViewProps) {
  return <div className={className}>{children}</div>;
}
