"use client";

import * as React from "react";
import { useId, useRef, useState } from "react";
import { LayoutGroup, motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";
import { SPRING_GENTLE } from "@/components/motion/tokens";

export interface Tab {
  id: string;
  label: string;
  icon?: React.ReactNode;
  badge?: string | number;
  disabled?: boolean;
}

export interface TabsProps extends React.HTMLAttributes<HTMLDivElement> {
  tabs: Tab[];
  activeTab?: string;
  defaultTab?: string;
  onTabChange?: (tabId: string) => void;
  variant?: "underline" | "pill";
}

const Tabs = React.forwardRef<HTMLDivElement, TabsProps>(
  (
    {
      className,
      tabs,
      activeTab,
      defaultTab,
      onTabChange,
      variant = "underline",
      ...props
    },
    ref
  ) => {
    const instanceId = useId();
    const prefersReducedMotion = useReducedMotion();

    const firstEnabledIndex = tabs.findIndex((t) => !t.disabled);
    const fallbackIndex = firstEnabledIndex !== -1 ? firstEnabledIndex : 0;

    const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
    const [uncontrolledIndex, setUncontrolledIndex] = useState<number>(() => {
      if (defaultTab !== undefined) {
        const idx = tabs.findIndex((t) => t.id === defaultTab && !t.disabled);
        if (idx !== -1) return idx;
      }
      return fallbackIndex;
    });

    const isControlled = activeTab !== undefined;
    const controlledIndex = isControlled
      ? tabs.findIndex((t) => t.id === activeTab)
      : -1;
    const safeUncontrolledIndex =
      tabs[uncontrolledIndex] && !tabs[uncontrolledIndex].disabled
        ? uncontrolledIndex
        : fallbackIndex;
    const activeIndex = isControlled
      ? controlledIndex !== -1
        ? controlledIndex
        : fallbackIndex
      : safeUncontrolledIndex;

    const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

    const handleSelectTab = (index: number, tabId: string) => {
      if (tabs[index]?.disabled) return;
      if (!isControlled) {
        setUncontrolledIndex(index);
      }
      onTabChange?.(tabId);
    };

    const findNextEnabledIndex = (start: number, step: 1 | -1): number => {
      if (tabs.length === 0) return -1;
      for (let offset = 1; offset <= tabs.length; offset++) {
        const candidate = (start + step * offset + tabs.length) % tabs.length;
        if (!tabs[candidate]?.disabled) {
          return candidate;
        }
      }
      return -1;
    };

    const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === "ArrowRight") {
        event.preventDefault();
        const nextIndex = findNextEnabledIndex(activeIndex, 1);
        if (nextIndex !== -1) {
          handleSelectTab(nextIndex, tabs[nextIndex].id);
          tabRefs.current[nextIndex]?.focus();
        }
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        const prevIndex = findNextEnabledIndex(activeIndex, -1);
        if (prevIndex !== -1) {
          handleSelectTab(prevIndex, tabs[prevIndex].id);
          tabRefs.current[prevIndex]?.focus();
        }
      } else if (event.key === "Home") {
        event.preventDefault();
        const first = tabs.findIndex((t) => !t.disabled);
        if (first !== -1) {
          handleSelectTab(first, tabs[first].id);
          tabRefs.current[first]?.focus();
        }
      } else if (event.key === "End") {
        event.preventDefault();
        for (let i = tabs.length - 1; i >= 0; i--) {
          if (!tabs[i]?.disabled) {
            handleSelectTab(i, tabs[i].id);
            tabRefs.current[i]?.focus();
            break;
          }
        }
      }
    };

    return (
      <div
        ref={ref}
        className={cn("relative w-full max-w-full", className)}
        {...props}
      >
        <div
          className={cn(
            "relative overflow-x-auto no-scrollbar",
            variant === "underline"
              ? "border-b border-border"
              : "inline-flex rounded-lg bg-surface-sunken p-1 border border-border/70"
          )}
        >
          <LayoutGroup id={instanceId}>
            <div
              role="tablist"
              aria-orientation="horizontal"
              onKeyDown={handleKeyDown}
              onMouseLeave={() => setHoveredIndex(null)}
              className={cn(
                "relative flex items-stretch min-w-max",
                variant === "underline" ? "space-x-1 h-[42px]" : "gap-1 h-8"
              )}
            >
              {tabs.map((tab, index) => {
                const isActive = index === activeIndex;
                const isHovered = index === hoveredIndex;

                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`tab-${tab.id}`}
                    aria-controls={`panel-${tab.id}`}
                    aria-selected={isActive}
                    aria-disabled={tab.disabled}
                    disabled={tab.disabled}
                    tabIndex={isActive ? 0 : -1}
                    ref={(el) => {
                      tabRefs.current[index] = el;
                    }}
                    className={cn(
                      "relative flex items-center gap-2 h-full px-3 text-[13.5px] font-medium transition-colors duration-150 cursor-pointer select-none outline-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring [&_svg]:size-4",
                      isActive
                        ? "text-foreground font-semibold"
                        : "text-text-secondary hover:text-foreground",
                      tab.disabled &&
                        "opacity-40 cursor-not-allowed hover:text-text-muted"
                    )}
                    onMouseEnter={() => {
                      if (!tab.disabled) setHoveredIndex(index);
                    }}
                    onFocus={() => {
                      if (!tab.disabled) setHoveredIndex(index);
                    }}
                    onBlur={() => setHoveredIndex(null)}
                    onClick={() => handleSelectTab(index, tab.id)}
                  >
                    {variant === "underline" &&
                      isHovered &&
                      !tab.disabled &&
                      (prefersReducedMotion ? (
                        <span
                          aria-hidden="true"
                          className="absolute inset-x-0 top-[5px] bottom-[5px] rounded-md bg-surface-hover pointer-events-none"
                        />
                      ) : (
                        <motion.span
                          layoutId={`vercel-tabs-hover-${instanceId}`}
                          aria-hidden="true"
                          transition={SPRING_GENTLE}
                          className="absolute inset-x-0 top-[5px] bottom-[5px] rounded-md bg-surface-hover pointer-events-none"
                        />
                      ))}

                    {isActive &&
                      (variant === "pill" ? (
                        prefersReducedMotion ? (
                          <span
                            aria-hidden="true"
                            className="absolute inset-0 rounded-md bg-card border border-border/80 shadow-xs pointer-events-none"
                          />
                        ) : (
                          <motion.span
                            layoutId={`vercel-tabs-pill-${instanceId}`}
                            aria-hidden="true"
                            transition={SPRING_GENTLE}
                            className="absolute inset-0 rounded-md bg-card border border-border/80 shadow-xs pointer-events-none"
                          />
                        )
                      ) : prefersReducedMotion ? (
                        <span
                          aria-hidden="true"
                          className="absolute inset-x-0 bottom-0 h-[2px] bg-primary rounded-full pointer-events-none z-10"
                        />
                      ) : (
                        <motion.span
                          layoutId={`vercel-tabs-active-${instanceId}`}
                          aria-hidden="true"
                          transition={SPRING_GENTLE}
                          className="absolute inset-x-0 bottom-0 h-[2px] bg-primary rounded-full pointer-events-none z-10"
                        />
                      ))}

                    {tab.icon && (
                      <span className="relative z-10 shrink-0 size-4 flex items-center justify-center text-text-muted group-aria-selected:text-primary">
                        {tab.icon}
                      </span>
                    )}
                    <span className="relative z-10">{tab.label}</span>
                    {tab.badge !== undefined && (
                      <span
                        className={cn(
                          "relative z-10 ml-0.5 text-[11px] px-1.5 py-0.5 rounded-md font-medium leading-none tabular-nums border",
                          isActive
                            ? "bg-[var(--primary-tint)] text-[var(--accent-foreground)] border-primary/20"
                            : "bg-surface-sunken text-text-secondary border-border"
                        )}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </LayoutGroup>
        </div>
      </div>
    );
  }
);

Tabs.displayName = "VercelTabs";

export { Tabs, Tabs as VercelTabs };
