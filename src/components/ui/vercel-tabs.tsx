"use client";

import * as React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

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
  /** Optional ID prefix for matching `role="tabpanel"` elements; omit to avoid dangling `aria-controls`. */
  panelIdPrefix?: string;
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
      panelIdPrefix,
      ...props
    },
    ref
  ) => {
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
    const scrollRef = useRef<HTMLDivElement | null>(null);
    const [canScrollLeft, setCanScrollLeft] = useState(false);
    const [canScrollRight, setCanScrollRight] = useState(false);

    const updateScrollState = useCallback(() => {
      const el = scrollRef.current;
      if (!el) return;
      setCanScrollLeft(el.scrollLeft > 4);
      setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    }, []);

    useEffect(() => {
      updateScrollState();
      const el = scrollRef.current;
      if (!el) return;
      let rafId = 0;
      const scheduleUpdate = () => {
        if (rafId) return;
        rafId = window.requestAnimationFrame(() => {
          rafId = 0;
          updateScrollState();
        });
      };
      const observer = new ResizeObserver(scheduleUpdate);
      observer.observe(el);
      window.addEventListener("resize", scheduleUpdate, { passive: true });
      return () => {
        if (rafId) window.cancelAnimationFrame(rafId);
        observer.disconnect();
        window.removeEventListener("resize", scheduleUpdate);
      };
    }, [tabs, updateScrollState]);

    const scrollTabsBy = (delta: number) => {
      scrollRef.current?.scrollBy({ left: delta, behavior: "smooth" });
    };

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
        className={cn(
          "relative flex items-center max-w-full min-w-0",
          variant === "underline"
            ? "w-full"
            : "inline-flex rounded-lg border border-border-strong bg-background p-1",
          className
        )}
        {...props}
      >
        {canScrollLeft && (
          <button
            type="button"
            aria-label="Scroll tabs left"
            onClick={() => scrollTabsBy(-180)}
            className={cn(
              "shrink-0 flex items-center justify-center px-1.5 text-text-secondary hover:text-foreground hover:bg-surface-hover transition-colors cursor-pointer",
              variant === "underline"
                ? "h-[42px] border-b border-border"
                : "h-8 rounded-md"
            )}
          >
            <ChevronLeft className="size-4" />
          </button>
        )}
        <div
          ref={scrollRef}
          onScroll={updateScrollState}
          className={cn(
            "relative flex-1 min-w-0 overflow-x-auto no-scrollbar",
            variant === "underline" && "border-b border-border"
          )}
        >
          <div
            role="tablist"
            aria-orientation="horizontal"
            onKeyDown={handleKeyDown}
            onMouseLeave={() => setHoveredIndex(null)}
            className={cn(
              "relative flex items-stretch min-w-max",
              variant === "underline" ? "space-x-0.5 h-[42px]" : "gap-1 h-8"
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
                  aria-controls={panelIdPrefix ? `${panelIdPrefix}-${tab.id}` : undefined}
                  aria-selected={isActive}
                  aria-disabled={tab.disabled}
                  disabled={tab.disabled}
                  tabIndex={isActive ? 0 : -1}
                  ref={(el) => {
                    tabRefs.current[index] = el;
                  }}
                  className={cn(
                    "group relative flex shrink-0 whitespace-nowrap items-center gap-1.5 h-full px-2.5 text-[13px] font-medium transition-colors duration-150 cursor-pointer select-none outline-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring [&_svg]:size-4",
                    isActive
                      ? variant === "pill"
                        ? "text-primary-foreground font-semibold"
                        : "text-foreground font-semibold"
                      : "text-text-secondary hover:text-[var(--link)]",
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
                  {variant === "underline" && isHovered && !tab.disabled && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 top-[5px] bottom-[5px] rounded-md bg-[var(--primary-pale)] dark:bg-[var(--accent)] pointer-events-none"
                    />
                  )}

                  {isActive &&
                    (variant === "pill" ? (
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 rounded-md bg-primary shadow-xs pointer-events-none"
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-0 h-[2px] bg-primary rounded-full pointer-events-none z-10"
                      />
                    ))}

                  {tab.icon && (
                    <span
                      className={cn(
                        "relative z-10 shrink-0 size-4 flex items-center justify-center transition-colors",
                        isActive
                          ? variant === "pill"
                            ? "text-primary-foreground"
                            : "text-primary"
                          : "text-text-muted group-hover:text-[var(--link)]"
                      )}
                    >
                      {tab.icon}
                    </span>
                  )}
                  <span className="relative z-10 whitespace-nowrap">{tab.label}</span>
                  {tab.badge !== undefined && (
                    <span
                      className={cn(
                        "relative z-10 ml-0.5 text-[13px] px-1.5 py-0.5 rounded-md font-medium leading-none tabular-nums",
                        isActive
                          ? variant === "pill"
                            ? "bg-primary-foreground/20 text-primary-foreground"
                            : "bg-[var(--primary-tint)] text-[var(--accent-foreground)]"
                          : "bg-surface-sunken text-text-secondary"
                      )}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
        {canScrollRight && (
          <button
            type="button"
            aria-label="Scroll tabs right"
            onClick={() => scrollTabsBy(180)}
            className={cn(
              "shrink-0 flex items-center justify-center px-1.5 text-text-secondary hover:text-foreground hover:bg-surface-hover transition-colors cursor-pointer",
              variant === "underline"
                ? "h-[42px] border-b border-border"
                : "h-8 rounded-md"
            )}
          >
            <ChevronRight className="size-4" />
          </button>
        )}
      </div>
    );
  }
);

Tabs.displayName = "VercelTabs";

export { Tabs, Tabs as VercelTabs };
