"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { m, useReducedMotion } from "framer-motion";
import { EASE_SOFT } from "./tokens";

export interface PageTransitionProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Subtle, snappy GPU-composited route transition (opacity + 4px vertical settle).
 * Avoids filter blur and scale transforms so nested fixed/sticky surfaces remain unaffected.
 */
export function PageTransition({ children, className }: PageTransitionProps) {
  const pathname = usePathname();
  const prefersReducedMotion = useReducedMotion();

  return (
    <m.div
      key={pathname}
      initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        prefersReducedMotion
          ? { duration: 0 }
          : { duration: 0.12, ease: EASE_SOFT }
      }
      className={className}
    >
      {children}
    </m.div>
  );
}
