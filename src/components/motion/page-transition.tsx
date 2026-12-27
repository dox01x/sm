"use client";

import * as React from "react";

export interface PageTransitionProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Zero-remount page container. Avoids keying by pathname (which previously destroyed
 * and remounted the entire route subtree + added a 120ms opacity delay on every click).
 */
export function PageTransition({ children, className }: PageTransitionProps) {
  return <div className={className}>{children}</div>;
}
