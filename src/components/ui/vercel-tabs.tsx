"use client";

import * as React from "react";
import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  useRubberBand,
  useSlidingIndicator,
} from "@/components/motion/ux-primitives";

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
    const tablistRef = useRef<HTMLDivElement | null>(null);

    // Rubber-band overscroll physics + dynamic edge fade masks
    const {
      scrollRef,
      contentRef,
      canScrollStart: canScrollLeft,
      canScrollEnd: canScrollRight,
    } = useRubberBand<HTMLDivElement>({ axis: "x" });

    // Morph/glide the same indicator element smoothly to the active tab
    const activeTabId = tabs[activeIndex]?.id;
    const indicator = useSlidingIndicator(
      tablistRef,
      '[role="tab"][aria-selected="true"]',
      [activeTabId, tabs.length, variant]
    );

    const scrollTabsBy = (delta: number) => {
      scrollRef.current?.scrollBy({ left: delta, behavior: "smooth" });
    };

    const handleSelectTab = (index: number, tabId: string) => {
      if (tabs[index]?.disabled) return;
      if (!isControlled) {
        setUncontrolledIndex(index);
      }
      onTabChange?.(tabId);
      // Keep newly chosen tab comfortably visible inside the scroll container
      tabRefs.current[index]?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
        inline: "nearest",
      });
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
              "ux-pressable shrink-0 flex items-center justify-center px-1.5 text-text-secondary hover:text-foreground hover:bg-surface-hover cursor-pointer",
              variant === "underline"
                ? "h-[44px] sm:h-[42px] border-b border-border"
                : "h-9 sm:h-8 rounded-md"
            )}
          >
            <ChevronLeft className="size-4" />
          </button>
        )}
        <div
          ref={scrollRef}
          data-mask-start={canScrollLeft ? "true" : undefined}
          data-mask-end={canScrollRight ? "true" : undefined}
          className={cn(
            "relative flex-1 min-w-0 overflow-x-auto no-scrollbar ux-mask-scroll-x",
            variant === "underline" && "border-b border-border"
          )}
        >
          <div ref={contentRef} className="w-max min-w-full">
            <div
              ref={tablistRef}
              role="tablist"
              aria-orientation="horizontal"
              onKeyDown={handleKeyDown}
              onMouseLeave={() => setHoveredIndex(null)}
              className={cn(
                "relative flex items-stretch min-w-max",
                variant === "underline"
                  ? "space-x-0.5 h-[44px] sm:h-[42px]"
                  : "gap-1 h-9 sm:h-8"
              )}
            >
              {/* Single persistent sliding indicator — morphs/glides smoothly across tabs */}
              {indicator.ready &&
                (variant === "pill" ? (
                  <span
                    aria-hidden="true"
                    style={{
                      width: indicator.width,
                      transform: `translate3d(${indicator.left}px, 0, 0)`,
                    }}
                    className="pointer-events-none absolute inset-y-0 left-0 rounded-md bg-primary shadow-xs transition-[transform,width] duration-200 ease-[var(--ease)] motion-reduce:transition-none z-0"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    style={{
                      width: indicator.width,
                      transform: `translate3d(${indicator.left}px, 0, 0)`,
                    }}
                    className="pointer-events-none absolute bottom-0 left-0 h-[2px] rounded-full bg-primary transition-[transform,width] duration-200 ease-[var(--ease)] motion-reduce:transition-none z-10"
                  />
                ))}

              {tabs.map((tab, index) => {
                const isActive = index === activeIndex;
                const isHovered = index === hoveredIndex;

                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`tab-${tab.id}`}
                    aria-controls={
                      panelIdPrefix ? `${panelIdPrefix}-${tab.id}` : undefined
                    }
                    aria-selected={isActive}
                    aria-disabled={tab.disabled}
                    disabled={tab.disabled}
                    tabIndex={isActive ? 0 : -1}
                    ref={(el) => {
                      tabRefs.current[index] = el;
                    }}
                    className={cn(
                      "ux-pressable group relative flex shrink-0 whitespace-nowrap items-center gap-1.5 h-full px-3 sm:px-2.5 text-[13px] font-medium cursor-pointer select-none outline-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring [&_svg]:size-4",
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

                    {/* Fallback indicator before layout measurement */}
                    {isActive && !indicator.ready &&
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
                    <span className="relative z-10 whitespace-nowrap">
                      {tab.label}
                    </span>
                    {tab.badge !== undefined && (
                      <span
                        className={cn(
                          "relative z-10 ml-0.5 text-[13px] px-1.5 py-0.5 rounded-md font-medium leading-none tabular-nums transition-colors duration-150",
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
        </div>
        {canScrollRight && (
          <button
            type="button"
            aria-label="Scroll tabs right"
            onClick={() => scrollTabsBy(180)}
            className={cn(
              "ux-pressable shrink-0 flex items-center justify-center px-1.5 text-text-secondary hover:text-foreground hover:bg-surface-hover cursor-pointer",
              variant === "underline"
                ? "h-[44px] sm:h-[42px] border-b border-border"
                : "h-9 sm:h-8 rounded-md"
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
