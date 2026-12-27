"use client";

import * as React from "react";

export interface StaggerContainerProps {
  children: React.ReactNode;
  className?: string;
  staggerDelay?: number;
  delayChildren?: number;
}

/**
 * Lightweight zero-dependency container wrapper (preserves API compatibility
 * without loading framer-motion or delaying first paint).
 */
export function StaggerContainer({
  children,
  className,
}: StaggerContainerProps) {
  return <div className={className}>{children}</div>;
}

export interface StaggerItemProps {
  children: React.ReactNode;
  className?: string;
}

export function StaggerItem({ children, className }: StaggerItemProps) {
  return <div className={className}>{children}</div>;
}

export interface ScrollRevealProps {
  children: React.ReactNode;
  className?: string;
  delayIndex?: number;
}

/**
 * Renders sections immediately at rest without scroll-triggered opacity hiding.
 */
export function ScrollReveal({ children, className }: ScrollRevealProps) {
  return <div className={className}>{children}</div>;
}
