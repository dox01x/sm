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
  const [hasMounted, setHasMounted] = React.useState(false);

  React.useEffect(() => {
    setHasMounted(true);
  }, []);

  const shouldAnimate = hasMounted && !prefersReducedMotion;

  return (
    <m.div
      key={pathname}
      initial={shouldAnimate ? { opacity: 0, y: 4 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={
        shouldAnimate
          ? { duration: 0.12, ease: EASE_SOFT }
          : { duration: 0 }
      }
      className={className}
    >
      {children}
    </m.div>
  );
}
