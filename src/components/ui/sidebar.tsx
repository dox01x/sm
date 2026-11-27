"use client";

import * as React from "react";
import Link from "next/link";
import { AnimatePresence, LayoutGroup, m, useReducedMotion } from "framer-motion";
import { Slot } from "radix-ui";
import {
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { SPRING_GENTLE } from "@/components/motion";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/* ─── Types ─────────────────────────────────────────────────── */

export type SidebarVariant =
  | "default"
  | "collapsible"
  | "icon-rail"
  | "floating"
  | "resizable";

export interface SidebarProps
  extends Omit<React.HTMLAttributes<HTMLElement>, "onChange"> {
  variant?: SidebarVariant;
  collapsed?: boolean;
  defaultCollapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  width?: number;
  collapsedWidth?: number;
  minWidth?: number;
  maxWidth?: number;
  "aria-label"?: string;
  children: React.ReactNode;
}

export type SidebarHeaderProps = React.HTMLAttributes<HTMLDivElement>;
export type SidebarNavProps = React.HTMLAttributes<HTMLDivElement>;

export interface SidebarSectionProps
  extends React.HTMLAttributes<HTMLDivElement> {
  label?: string;
}

export interface SidebarItemProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: React.ReactNode;
  active?: boolean;
  href?: string;
  external?: boolean;
  badge?: React.ReactNode;
  asChild?: boolean;
}

export interface SidebarNestedProps {
  icon?: React.ReactNode;
  label: string;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  active?: boolean;
  children: React.ReactNode;
}

export type SidebarFooterProps = React.HTMLAttributes<HTMLDivElement>;

export interface SidebarToggleProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  children?:
    | React.ReactNode
    | ((state: { collapsed: boolean }) => React.ReactNode);
  collapsed?: boolean;
  onToggle?: () => void;
}

/* ─── Motion constants ──────────────────────────────────────── */

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];

/* ─── Context ───────────────────────────────────────────────── */

type SidebarContextValue = {
  variant: SidebarVariant;
  collapsed: boolean;
  toggleCollapsed: () => void;
  navId: string;
};

const SidebarContext = React.createContext<SidebarContextValue | null>(null);

function useSidebarContext() {
  const ctx = React.useContext(SidebarContext);
  if (!ctx)
    throw new Error("Sidebar compound components must be used within <Sidebar>");
  return ctx;
}

export function useSidebar(): {
  variant: SidebarVariant;
  collapsed: boolean;
  toggleCollapsed: () => void;
} {
  const { variant, collapsed, toggleCollapsed } = useSidebarContext();
  return { variant, collapsed, toggleCollapsed };
}

/* ─── Resizable width hook ──────────────────────────────────── */

function useResizableWidth(initial: number, min: number, max: number) {
  const [width, setWidth] = React.useState(initial);
  const [isDragging, setIsDragging] = React.useState(false);
  const dragState = React.useRef<{ startX: number; startWidth: number } | null>(
    null
  );

  const clamp = React.useCallback(
    (value: number) => Math.min(max, Math.max(min, value)),
    [min, max]
  );

  const onPointerDown = React.useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault();
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      dragState.current = { startX: e.clientX, startWidth: width };
      setIsDragging(true);
    },
    [width]
  );

  React.useEffect(() => {
    if (!isDragging) return;

    const onPointerMove = (e: PointerEvent) => {
      if (!dragState.current) return;
      const delta = e.clientX - dragState.current.startX;
      setWidth(clamp(dragState.current.startWidth + delta));
    };

    const onPointerUp = () => {
      dragState.current = null;
      setIsDragging(false);
    };

    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", onPointerUp);
    return () => {
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerup", onPointerUp);
    };
  }, [isDragging, clamp]);

  const onKeyDown = React.useCallback(
    (e: React.KeyboardEvent) => {
      const step = e.shiftKey ? 48 : 16;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setWidth((w) => clamp(w - step));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setWidth((w) => clamp(w + step));
      } else if (e.key === "Home") {
        e.preventDefault();
        setWidth(min);
      } else if (e.key === "End") {
        e.preventDefault();
        setWidth(max);
      }
    },
    [clamp, min, max]
  );

  const reset = React.useCallback(() => setWidth(initial), [initial]);

  return { width, isDragging, onPointerDown, onKeyDown, reset };
}

/* ─── Shared item styling ───────────────────────────────────── */

const itemBaseClasses = cn(
  "group/sidebar-item relative flex w-full min-h-[34px] items-center gap-2.5 rounded-lg px-2.5 py-[6px]",
  "text-[13.5px] font-medium leading-none outline-none select-none whitespace-nowrap",
  "transition-colors duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
  "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-sidebar",
  "disabled:pointer-events-none disabled:opacity-40"
);

const itemInactiveClasses = cn(
  "text-[var(--sidebar-text)]",
  "hover:text-foreground",
  "hover:bg-[var(--sidebar-hover)]"
);

const itemActiveClasses = "text-foreground font-semibold";

const activePillClasses = cn(
  "pointer-events-none absolute inset-0 rounded-lg",
  "bg-[var(--sidebar-accent)] border border-primary/15"
);

/* ─── <Sidebar> ─────────────────────────────────────────────── */

export const Sidebar = React.forwardRef<HTMLElement, SidebarProps>(
  (
    {
      variant = "default",
      collapsed: controlledCollapsed,
      defaultCollapsed = false,
      onCollapsedChange,
      width: widthProp = 248,
      collapsedWidth = 64,
      minWidth = 180,
      maxWidth = 400,
      className,
      children,
      "aria-label": ariaLabel = "Sidebar",
      style,
      ...props
    },
    ref
  ) => {
    const reactId = React.useId();
    const prefersReducedMotion = useReducedMotion();
    const isCollapsible = variant === "collapsible";
    const isIconRail = variant === "icon-rail";
    const isResizable = variant === "resizable";

    const [internalCollapsed, setInternalCollapsed] =
      React.useState(defaultCollapsed);
    const isControlled = controlledCollapsed !== undefined;
    const collapsed = isIconRail
      ? true
      : isCollapsible
        ? isControlled
          ? controlledCollapsed
          : internalCollapsed
        : false;

    const toggleCollapsed = React.useCallback(() => {
      if (!isCollapsible) return;
      const next = !collapsed;
      if (!isControlled) setInternalCollapsed(next);
      onCollapsedChange?.(next);
    }, [isCollapsible, collapsed, isControlled, onCollapsedChange]);

    const resize = useResizableWidth(widthProp, minWidth, maxWidth);

    const effectiveWidth = collapsed
      ? collapsedWidth
      : isResizable
        ? resize.width
        : widthProp;

    const ctx = React.useMemo<SidebarContextValue>(
      () => ({
        variant,
        collapsed,
        toggleCollapsed,
        navId: `sidebar-${reactId}`,
      }),
      [variant, collapsed, toggleCollapsed, reactId]
    );

    return (
      <TooltipProvider delayDuration={180}>
        <SidebarContext.Provider value={ctx}>
          <nav
            ref={ref}
            aria-label={ariaLabel}
            data-slot="sidebar"
            data-variant={variant}
            data-collapsed={collapsed ? "true" : "false"}
            data-dragging={resize.isDragging ? "true" : undefined}
            style={{
              ...style,
              width: effectiveWidth,
              flexShrink: 0,
              transition:
                resize.isDragging || prefersReducedMotion
                  ? "none"
                  : "width 240ms cubic-bezier(0.32,0.72,0,1)",
            }}
            className={cn(
              "relative isolate flex h-full flex-col overflow-hidden bg-sidebar text-sidebar-foreground",
              resize.isDragging && "select-none",
              className
            )}
            {...props}
          >
            <LayoutGroup id={ctx.navId}>{children}</LayoutGroup>
            {isResizable && (
              <div
                role="separator"
                tabIndex={0}
                aria-orientation="vertical"
                aria-label="Resize sidebar"
                aria-valuemin={minWidth}
                aria-valuemax={maxWidth}
                aria-valuenow={Math.round(resize.width)}
                data-slot="sidebar-resize-handle"
                onPointerDown={resize.onPointerDown}
                onKeyDown={resize.onKeyDown}
                onDoubleClick={resize.reset}
                className={cn(
                  "absolute inset-y-0 right-0 z-20 w-1.5 cursor-col-resize outline-none",
                  "after:absolute after:inset-y-0 after:right-0 after:w-[2px]",
                  "after:bg-transparent after:transition-colors after:duration-150",
                  "hover:after:bg-border-strong focus-visible:after:bg-primary"
                )}
              />
            )}
          </nav>
        </SidebarContext.Provider>
      </TooltipProvider>
    );
  }
);
Sidebar.displayName = "Sidebar";

/* ─── Fading label ──────────────────────────────────────────── */

function FadingLabel({
  show,
  className,
  children,
}: {
  show: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const prefersReducedMotion = useReducedMotion();
  return (
    <AnimatePresence initial={false}>
      {show && (
        <m.span
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{
            duration: prefersReducedMotion ? 0 : 0.12,
            ease: EASE_OUT,
          }}
          className={className}
        >
          {children}
        </m.span>
      )}
    </AnimatePresence>
  );
}

/* ─── <SidebarHeader> ───────────────────────────────────────── */

export const SidebarHeader = React.forwardRef<
  HTMLDivElement,
  SidebarHeaderProps
>(({ className, children, onClick, ...props }, ref) => {
  const { collapsed, variant, toggleCollapsed } = useSidebarContext();
  const isCollapsible = variant === "collapsible";

  const visibleChildren = collapsed
    ? React.Children.toArray(children).filter(
        (child) =>
          !(React.isValidElement(child) && child.type === SidebarToggle)
      )
    : children;

  return (
    <div
      ref={ref}
      data-slot="sidebar-header"
      data-collapsed={collapsed ? "true" : "false"}
      role={collapsed && isCollapsible ? "button" : undefined}
      tabIndex={collapsed && isCollapsible ? 0 : undefined}
      aria-label={collapsed && isCollapsible ? "Expand sidebar" : undefined}
      onClick={(e) => {
        onClick?.(e);
        if (collapsed && isCollapsible) toggleCollapsed();
      }}
      onKeyDown={(e) => {
        if (
          collapsed &&
          isCollapsible &&
          (e.key === "Enter" || e.key === " ")
        ) {
          e.preventDefault();
          toggleCollapsed();
        }
      }}
      className={cn(
        "flex shrink-0 items-center",
        collapsed
          ? cn(
              "flex-col justify-center gap-2 px-0 py-3",
              isCollapsible &&
                "cursor-pointer select-none outline-none rounded-lg hover:bg-[var(--sidebar-hover)] transition-colors"
            )
          : "h-[58px] gap-2.5 px-3.5",
        className
      )}
      {...props}
    >
      {visibleChildren}
    </div>
  );
});
SidebarHeader.displayName = "SidebarHeader";

/* ─── <SidebarNav> ──────────────────────────────────────────── */

export const SidebarNav = React.forwardRef<HTMLDivElement, SidebarNavProps>(
  ({ className, children, ...props }, ref) => {
    const { navId } = useSidebarContext();
    return (
      <div
        ref={ref}
        id={navId}
        data-slot="sidebar-nav"
        className={cn(
          "min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain py-2 thin-scrollbar sidebar-nav",
          className
        )}
        {...props}
      >
        {children}
      </div>
    );
  }
);
SidebarNav.displayName = "SidebarNav";

/* ─── <SidebarSection> ──────────────────────────────────────── */

export const SidebarSection = React.forwardRef<
  HTMLDivElement,
  SidebarSectionProps
>(({ className, label, children, ...props }, ref) => {
  const { collapsed } = useSidebarContext();
  return (
    <div
      ref={ref}
      data-slot="sidebar-section"
      role="group"
      aria-label={label}
      className={cn("py-0.5", className)}
      {...props}
    >
      {label && !collapsed && (
        <div className="flex h-[24px] items-end px-3.5 pb-1">
          <span className="text-[10.5px] font-medium uppercase leading-none tracking-[0.06em] text-text-muted whitespace-nowrap">
            {label}
          </span>
        </div>
      )}
      <div className="flex flex-col gap-0.5 px-2">{children}</div>
    </div>
  );
});
SidebarSection.displayName = "SidebarSection";

/* ─── Active pill ───────────────────────────────────────────── */

function ActivePill({ navId }: { navId: string }) {
  const prefersReducedMotion = useReducedMotion();
  if (prefersReducedMotion) {
    return (
      <span aria-hidden="true" className={activePillClasses}>
        <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-full bg-primary" />
      </span>
    );
  }
  return (
    <m.span
      aria-hidden="true"
      layoutId={`${navId}-active-pill`}
      transition={SPRING_GENTLE}
      className={activePillClasses}
    >
      <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-full bg-primary" />
    </m.span>
  );
}

/* ─── <SidebarItem> ─────────────────────────────────────────── */

export const SidebarItem = React.forwardRef<
  HTMLButtonElement,
  SidebarItemProps
>(
  (
    {
      className,
      icon,
      active = false,
      href,
      external = false,
      badge,
      asChild = false,
      children,
      disabled,
      ...props
    },
    ref
  ) => {
    const { collapsed, navId } = useSidebarContext();
    const composedClassName = cn(
      itemBaseClasses,
      collapsed && "justify-center px-0",
      active ? itemActiveClasses : itemInactiveClasses,
      className
    );
    const tooltipLabel = typeof children === "string" ? children : undefined;

    if (asChild && React.isValidElement(children)) {
      return (
        <Slot.Root
          ref={ref as React.Ref<HTMLElement>}
          data-slot="sidebar-item"
          data-active={active ? "true" : undefined}
          aria-current={active ? "page" : undefined}
          className={composedClassName}
          {...(props as React.HTMLAttributes<HTMLElement>)}
        >
          {children}
        </Slot.Root>
      );
    }

    const content = (
      <>
        {active ? <ActivePill navId={navId} /> : null}
        {icon ? (
          <span
            data-slot="sidebar-item-icon"
            className={cn(
              "relative z-10 flex size-4.5 shrink-0 items-center justify-center transition-colors duration-150",
              active
                ? "text-primary"
                : "text-[var(--sidebar-icons)] group-hover/sidebar-item:text-foreground"
            )}
          >
            {icon}
          </span>
        ) : null}
        <FadingLabel
          show={!collapsed}
          className="relative z-10 min-w-0 flex-1 truncate text-left"
        >
          {children}
        </FadingLabel>
        {badge ? (
          <FadingLabel
            show={!collapsed}
            className="relative z-10 flex shrink-0 items-center"
          >
            {badge}
          </FadingLabel>
        ) : null}
      </>
    );

    const element = href ? (
      <Link
        ref={ref as unknown as React.Ref<HTMLAnchorElement>}
        data-slot="sidebar-item"
        data-active={active ? "true" : undefined}
        aria-current={active ? "page" : undefined}
        aria-label={collapsed && tooltipLabel ? tooltipLabel : undefined}
        href={href}
        target={external ? "_blank" : undefined}
        rel={external ? "noopener noreferrer" : undefined}
        className={composedClassName}
        {...(props as unknown as React.AnchorHTMLAttributes<HTMLAnchorElement>)}
      >
        {content}
      </Link>
    ) : (
      <button
        ref={ref}
        type="button"
        data-slot="sidebar-item"
        data-active={active ? "true" : undefined}
        aria-current={active ? "page" : undefined}
        aria-label={collapsed && tooltipLabel ? tooltipLabel : undefined}
        disabled={disabled}
        className={composedClassName}
        {...props}
      >
        {content}
      </button>
    );

    if (collapsed && tooltipLabel) {
      return (
        <Tooltip>
          <TooltipTrigger asChild>{element}</TooltipTrigger>
          <TooltipContent side="right">{tooltipLabel}</TooltipContent>
        </Tooltip>
      );
    }

    return element;
  }
);
SidebarItem.displayName = "SidebarItem";

/* ─── <SidebarNested> ───────────────────────────────────────── */

export const SidebarNested = React.forwardRef<
  HTMLDivElement,
  SidebarNestedProps
>(
  (
    {
      icon,
      label,
      open: controlledOpen,
      defaultOpen = false,
      onOpenChange,
      active = false,
      children,
    },
    ref
  ) => {
    const { collapsed, navId } = useSidebarContext();
    const prefersReducedMotion = useReducedMotion();
    const reactId = React.useId();

    const [internalOpen, setInternalOpen] = React.useState(defaultOpen);
    const [flyoutOpen, setFlyoutOpen] = React.useState(false);
    const isControlled = controlledOpen !== undefined;
    const open = isControlled ? controlledOpen : internalOpen;

    const toggle = React.useCallback(() => {
      if (collapsed) return;
      const next = !open;
      if (!isControlled) setInternalOpen(next);
      onOpenChange?.(next);
    }, [collapsed, open, isControlled, onOpenChange]);

    const contentId = `sidebar-nested-content-${reactId}`;

    // In collapsed icon-rail mode, clicking opens a clean floating flyout popover
    // (`@dhxwhy/rail-panel-sidebar` peek ergonomics) while keeping tooltip labels.
    if (collapsed) {
      return (
        <div ref={ref} data-slot="sidebar-nested" className="flex flex-col">
          <Popover open={flyoutOpen} onOpenChange={setFlyoutOpen}>
            <Tooltip>
              <TooltipTrigger asChild>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    data-slot="sidebar-nested-trigger"
                    data-active={active ? "true" : undefined}
                    aria-label={label}
                    className={cn(
                      itemBaseClasses,
                      "justify-center px-0 cursor-pointer",
                      active ? itemActiveClasses : itemInactiveClasses
                    )}
                  >
                    {active && <ActivePill navId={navId} />}
                    {icon && (
                      <span
                        data-slot="sidebar-nested-icon"
                        className={cn(
                          "relative z-10 flex size-4.5 shrink-0 items-center justify-center transition-colors duration-150",
                          active
                            ? "text-primary"
                            : "text-[var(--sidebar-icons)] group-hover/sidebar-item:text-foreground"
                        )}
                      >
                        {icon}
                      </span>
                    )}
                  </button>
                </PopoverTrigger>
              </TooltipTrigger>
              <TooltipContent side="right">{label}</TooltipContent>
            </Tooltip>
            <PopoverContent
              side="right"
              align="start"
              sideOffset={10}
              className="w-56 p-1.5"
            >
              <p className="px-2.5 py-1.5 text-[11px] font-medium uppercase tracking-wider text-text-muted border-b border-border mb-1">
                {label}
              </p>
              <div
                className="flex flex-col gap-0.5"
                onClick={() => setFlyoutOpen(false)}
              >
                {children}
              </div>
            </PopoverContent>
          </Popover>
        </div>
      );
    }

    return (
      <div ref={ref} data-slot="sidebar-nested" className="flex flex-col">
        <button
          type="button"
          data-slot="sidebar-nested-trigger"
          data-open={open ? "true" : "false"}
          data-active={active ? "true" : undefined}
          aria-expanded={open}
          aria-controls={contentId}
          onClick={toggle}
          className={cn(
            itemBaseClasses,
            "cursor-pointer",
            active ? "text-foreground font-semibold" : itemInactiveClasses
          )}
        >
          {icon && (
            <span
              data-slot="sidebar-nested-icon"
              className={cn(
                "relative z-10 flex size-4.5 shrink-0 items-center justify-center transition-colors duration-150",
                active
                  ? "text-primary"
                  : "text-[var(--sidebar-icons)] group-hover/sidebar-item:text-foreground"
              )}
            >
              {icon}
            </span>
          )}
          <span className="relative z-10 min-w-0 flex-1 truncate text-left">
            {label}
          </span>
          <span className="relative z-10 flex shrink-0 items-center">
            <m.span
              aria-hidden="true"
              animate={{ rotate: open ? 90 : 0 }}
              transition={{
                duration: prefersReducedMotion ? 0 : 0.18,
                ease: EASE_OUT,
              }}
              className="flex items-center justify-center text-text-muted"
            >
              <ChevronRight className="size-3.5" strokeWidth={1.75} />
            </m.span>
          </span>
        </button>
        <AnimatePresence initial={false}>
          {open && (
            <m.div
              id={contentId}
              data-slot="sidebar-nested-content"
              initial={prefersReducedMotion ? false : { height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
              transition={{
                height: {
                  duration: prefersReducedMotion ? 0 : 0.22,
                  ease: EASE_OUT,
                },
                opacity: {
                  duration: prefersReducedMotion ? 0 : 0.14,
                  ease: EASE_OUT,
                },
              }}
              className="overflow-hidden"
            >
              <div className="relative ml-[17px] flex flex-col gap-0.5 py-0.5 pl-2.5 before:absolute before:inset-y-1 before:left-0 before:w-px before:bg-border">
                {children}
              </div>
            </m.div>
          )}
        </AnimatePresence>
      </div>
    );
  }
);
SidebarNested.displayName = "SidebarNested";

/* ─── <SidebarFooter> ───────────────────────────────────────── */

export const SidebarFooter = React.forwardRef<
  HTMLDivElement,
  SidebarFooterProps
>(({ className, children, ...props }, ref) => {
  const { collapsed } = useSidebarContext();
  return (
    <div
      ref={ref}
      data-slot="sidebar-footer"
      data-collapsed={collapsed ? "true" : "false"}
      className={cn(
        "flex shrink-0 items-center py-2.5 border-t border-[var(--sidebar-border)]",
        collapsed ? "justify-center px-0" : "gap-2 px-3",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
});
SidebarFooter.displayName = "SidebarFooter";

/* ─── <SidebarToggle> ───────────────────────────────────────── */

export const SidebarToggle = React.forwardRef<
  HTMLButtonElement,
  SidebarToggleProps
>(
  (
    { className, children, collapsed: collapsedProp, onToggle, ...props },
    ref
  ) => {
    const ctx = React.useContext(SidebarContext);
    const usesContext = ctx?.variant === "collapsible";

    const collapsed = usesContext ? ctx!.collapsed : collapsedProp;
    const toggle = usesContext ? ctx!.toggleCollapsed : onToggle;

    if (collapsed === undefined || !toggle) return null;

    return (
      <button
        ref={ref}
        type="button"
        data-slot="sidebar-toggle"
        data-collapsed={collapsed ? "true" : "false"}
        onClick={toggle}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-expanded={!collapsed}
        className={cn(
          "flex size-7.5 shrink-0 items-center justify-center rounded-md outline-none cursor-pointer",
          "text-text-muted hover:bg-[var(--sidebar-hover)] hover:text-foreground",
          "focus-visible:ring-2 focus-visible:ring-ring",
          "transition-colors duration-150",
          className
        )}
        {...props}
      >
        {typeof children === "function" ? (
          children({ collapsed })
        ) : (
          children ??
          (collapsed ? (
            <PanelLeftOpen className="size-4" strokeWidth={1.75} />
          ) : (
            <PanelLeftClose className="size-4" strokeWidth={1.75} />
          ))
        )}
      </button>
    );
  }
);
SidebarToggle.displayName = "SidebarToggle";
