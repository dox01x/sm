"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronRight, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { useReducedMotion } from "@/lib/hooks/use-reduced-motion";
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

/* â”€â”€â”€ Types â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

export type SidebarVariant = "default" | "collapsible";

export interface SidebarProps
  extends Omit<React.HTMLAttributes<HTMLElement>, "onChange"> {
  variant?: SidebarVariant;
  collapsed?: boolean;
  defaultCollapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  width?: number;
  collapsedWidth?: number;
  "aria-label"?: string;
  children: React.ReactNode;
}

export type SidebarHeaderProps = Omit<
  React.HTMLAttributes<HTMLDivElement>,
  "onClick"
>;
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
}

export interface SidebarNestedProps {
  icon?: React.ReactNode;
  label: string;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  active?: boolean;
  triggerClassName?: string;
  children: React.ReactNode;
}

export interface SidebarToggleProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  collapsed?: boolean;
  onToggle?: () => void;
}

/* â”€â”€â”€ Context â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

type SidebarContextValue = {
  variant: SidebarVariant;
  collapsed: boolean;
  toggleCollapsed: () => void;
  navId: string;
  onItemSelect?: () => void;
};

const SidebarContext = React.createContext<SidebarContextValue | null>(null);

function useSidebarContext() {
  const ctx = React.useContext(SidebarContext);
  if (!ctx) {
    throw new Error("Sidebar compound components must be used within <Sidebar>");
  }
  return ctx;
}

/* â”€â”€â”€ Shared item styling â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

const itemBaseClasses = cn(
  "group/sidebar-item relative flex w-full items-center gap-2.5 rounded-lg px-3",
  "leading-none outline-none select-none whitespace-nowrap",
  "transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]",
  "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-sidebar",
  "disabled:pointer-events-none disabled:opacity-40"
);

const itemInactiveClasses = cn(
  "text-[var(--sidebar-text)]",
  "hover:text-foreground",
  "hover:bg-[var(--sidebar-hover)]"
);

const itemActiveClasses =
  "text-[var(--sidebar-accent-foreground)] font-medium";

const activePillClasses = cn(
  "pointer-events-none absolute inset-0 rounded-lg",
  "bg-[var(--sidebar-accent)] border border-primary/15 dark:border-primary/25"
);

/* â”€â”€â”€ <Sidebar> â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

export const Sidebar = React.forwardRef<HTMLElement, SidebarProps>(
  (
    {
      variant = "default",
      collapsed: controlledCollapsed,
      defaultCollapsed = false,
      onCollapsedChange,
      width = 248,
      collapsedWidth = 64,
      className,
      children,
      "aria-label": ariaLabel = "Sidebar navigation",
      style,
      ...props
    },
    ref
  ) => {
    const reactId = React.useId();
    const prefersReducedMotion = useReducedMotion();
    const isCollapsible = variant === "collapsible";

    const [internalCollapsed, setInternalCollapsed] =
      React.useState(defaultCollapsed);
    const isControlled = controlledCollapsed !== undefined;
    const collapsed = isCollapsible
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

    const effectiveWidth = collapsed ? collapsedWidth : width;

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
            style={{
              ...style,
              width: effectiveWidth,
              flexShrink: 0,
              transition: prefersReducedMotion
                ? "none"
                : "width 220ms cubic-bezier(0.22,1,0.36,1)",
            }}
            className={cn(
              "relative isolate flex h-full flex-col overflow-hidden bg-sidebar text-sidebar-foreground",
              className
            )}
            {...props}
          >
            {children}
          </nav>
        </SidebarContext.Provider>
      </TooltipProvider>
    );
  }
);
Sidebar.displayName = "Sidebar";

/* â”€â”€â”€ <SidebarHeader> â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

export const SidebarHeader = React.forwardRef<
  HTMLDivElement,
  SidebarHeaderProps
>(({ className, children, ...props }, ref) => {
  const { collapsed, variant, toggleCollapsed } = useSidebarContext();
  const isCollapsible = variant === "collapsible";

  const visibleChildren = collapsed
    ? React.Children.toArray(children).filter(
        (child) =>
          !(React.isValidElement(child) && child.type === SidebarToggle)
      )
    : children;

  if (collapsed && isCollapsible) {
    return (
      <div
        ref={ref}
        data-slot="sidebar-header"
        data-collapsed="true"
        className={cn(
          "flex shrink-0 h-[68px] items-center justify-center px-2",
          className
        )}
        {...props}
      >
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-label="Expand sidebar"
              onClick={toggleCollapsed}
              className="flex size-10 items-center justify-center rounded-lg cursor-pointer select-none outline-none hover:bg-[var(--sidebar-hover)] focus-visible:ring-2 focus-visible:ring-ring transition-colors"
            >
              {visibleChildren}
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">Expand sidebar</TooltipContent>
        </Tooltip>
      </div>
    );
  }

  return (
    <div
      ref={ref}
      data-slot="sidebar-header"
      data-collapsed="false"
      className={cn(
        "flex shrink-0 h-[68px] items-center gap-2.5 px-3",
        className
      )}
      {...props}
    >
      {visibleChildren}
    </div>
  );
});
SidebarHeader.displayName = "SidebarHeader";

/* â”€â”€â”€ <SidebarNav> â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

export const SidebarNav = React.forwardRef<HTMLDivElement, SidebarNavProps>(
  ({ className, children, ...props }, ref) => {
    const { navId } = useSidebarContext();
    return (
      <div
        ref={ref}
        id={navId}
        data-slot="sidebar-nav"
        className={cn(
          "min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain py-3 thin-scrollbar sidebar-nav",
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

/* â”€â”€â”€ <SidebarSection> â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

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
      className={cn("px-2", className)}
      {...props}
    >
      {label && !collapsed && (
        <div className="flex h-6 items-end px-3 pb-1">
          <span className="text-[13px] font-medium leading-none text-text-muted whitespace-nowrap">
            {label}
          </span>
        </div>
      )}
      <div className="flex flex-col gap-0.5">{children}</div>
    </div>
  );
});
SidebarSection.displayName = "SidebarSection";

/* â”€â”€â”€ <SidebarDivider> â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

export function SidebarDivider({ className }: { className?: string }) {
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      className={cn("my-2.5 mx-3 h-px bg-[var(--sidebar-border)]/80", className)}
    />
  );
}

/* â”€â”€â”€ Active pill â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

function ActivePill() {
  return <span aria-hidden="true" className={activePillClasses} />;
}

/* â”€â”€â”€ <SidebarItem> â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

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
      children,
      disabled,
      onClick,
      ...props
    },
    ref
  ) => {
    const { collapsed, onItemSelect } = useSidebarContext();
    const composedClassName = cn(
      itemBaseClasses,
      collapsed && "justify-center px-0",
      active ? itemActiveClasses : itemInactiveClasses,
      className
    );
    const tooltipLabel = typeof children === "string" ? children : undefined;

    const handleClick = (
      event: React.MouseEvent<HTMLButtonElement | HTMLAnchorElement>
    ) => {
      onClick?.(event as React.MouseEvent<HTMLButtonElement>);
      onItemSelect?.();
    };

    const content = (
      <>
        {active ? <ActivePill /> : null}
        {icon ? (
          <span
            data-slot="sidebar-item-icon"
            className={cn(
              "relative z-10 flex size-4 shrink-0 items-center justify-center transition-colors duration-150",
              active
                ? "text-[var(--sidebar-accent-foreground)]"
                : "text-[var(--sidebar-icons)] group-hover/sidebar-item:text-foreground"
            )}
          >
            {icon}
          </span>
        ) : null}
        {!collapsed && (
          <span className="relative z-10 min-w-0 flex-1 truncate text-left">
            {children}
          </span>
        )}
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
        prefetch={false}
        onClick={handleClick}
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
        onClick={handleClick}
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

/* â”€â”€â”€ <SidebarNested> â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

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
      triggerClassName,
      children,
    },
    ref
  ) => {
    const ctx = useSidebarContext();
    const { collapsed } = ctx;
    const reactId = React.useId();

    const [internalOpen, setInternalOpen] = React.useState(defaultOpen);
    const [flyoutOpen, setFlyoutOpen] = React.useState(false);
    const isControlled = controlledOpen !== undefined;
    const open = isControlled ? controlledOpen : internalOpen;

    const closeFlyout = React.useCallback(() => setFlyoutOpen(false), []);

    const expandedFlyoutCtx = React.useMemo<SidebarContextValue>(
      () => ({
        ...ctx,
        collapsed: false,
        navId: `${ctx.navId}-flyout-${reactId}`,
        onItemSelect: closeFlyout,
      }),
      [ctx, reactId, closeFlyout]
    );

    const toggle = React.useCallback(() => {
      if (collapsed) return;
      const next = !open;
      if (!isControlled) setInternalOpen(next);
      onOpenChange?.(next);
    }, [collapsed, open, isControlled, onOpenChange]);

    const contentId = `sidebar-nested-content-${reactId}`;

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
                      "h-9 justify-center px-0 cursor-pointer",
                      active ? itemActiveClasses : itemInactiveClasses
                    )}
                  >
                    {active && <ActivePill />}
                    {icon && (
                      <span
                        data-slot="sidebar-nested-icon"
                        className={cn(
                          "relative z-10 flex size-4 shrink-0 items-center justify-center transition-colors duration-150",
                          active
                            ? "text-[var(--sidebar-accent-foreground)]"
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
              className="w-56 p-1.5 rounded-xl border-border bg-card shadow-[var(--shadow-menu)]"
            >
              <p className="px-2.5 py-1.5 text-[13px] font-medium text-text-muted border-b border-border mb-1">
                {label}
              </p>
              <SidebarContext.Provider value={expandedFlyoutCtx}>
                <div className="flex flex-col gap-0.5">{children}</div>
              </SidebarContext.Provider>
            </PopoverContent>
          </Popover>
        </div>
      );
    }

    const showCollapsedActiveHighlight = active && !open;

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
            "cursor-pointer text-[14px] font-medium",
            showCollapsedActiveHighlight
              ? "bg-[var(--sidebar-accent)] text-[var(--sidebar-accent-foreground)]"
              : active
                ? "text-foreground hover:bg-[var(--sidebar-hover)]"
                : itemInactiveClasses,
            triggerClassName
          )}
        >
          {icon && (
            <span
              data-slot="sidebar-nested-icon"
              className={cn(
                "relative z-10 flex size-4 shrink-0 items-center justify-center transition-colors duration-150",
                showCollapsedActiveHighlight
                  ? "text-[var(--sidebar-accent-foreground)]"
                  : active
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
            <span
              aria-hidden="true"
              className={cn(
                "flex items-center justify-center transition-transform duration-150 motion-reduce:transition-none",
                open && "rotate-90",
                showCollapsedActiveHighlight
                  ? "text-[var(--sidebar-accent-foreground)]"
                  : "text-[var(--sidebar-icons)]"
              )}
            >
              <ChevronRight className="size-3.5" strokeWidth={1.75} />
            </span>
          </span>
        </button>
        {open && (
          <div
            id={contentId}
            data-slot="sidebar-nested-content"
            className="overflow-hidden animate-in fade-in duration-150"
          >
            <div className="relative ml-5 mt-0.5 mb-1 flex flex-col gap-0.5 pl-3 before:absolute before:inset-y-1 before:left-0 before:w-px before:bg-[var(--sidebar-border)]">
              {children}
            </div>
          </div>
        )}
      </div>
    );
  }
);
SidebarNested.displayName = "SidebarNested";

/* â”€â”€â”€ <SidebarToggle> â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

export const SidebarToggle = React.forwardRef<
  HTMLButtonElement,
  SidebarToggleProps
>(({ className, collapsed: collapsedProp, onToggle, ...props }, ref) => {
  const ctx = React.useContext(SidebarContext);
  const usesContext = ctx?.variant === "collapsible";

  const collapsed = usesContext ? ctx!.collapsed : collapsedProp;
  const toggle = usesContext ? ctx!.toggleCollapsed : onToggle;

  if (collapsed === undefined || !toggle) return null;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          ref={ref}
          type="button"
          data-slot="sidebar-toggle"
          data-collapsed={collapsed ? "true" : "false"}
          onClick={toggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-lg outline-none cursor-pointer",
            "text-[var(--sidebar-icons)] hover:bg-[var(--sidebar-hover)] hover:text-foreground",
            "focus-visible:ring-2 focus-visible:ring-ring",
            "transition-colors duration-150",
            className
          )}
          {...props}
        >
          {collapsed ? (
            <PanelLeftOpen className="size-4" strokeWidth={1.75} />
          ) : (
            <PanelLeftClose className="size-4" strokeWidth={1.75} />
          )}
        </button>
      </TooltipTrigger>
      <TooltipContent side="right">
        {collapsed ? "Expand sidebar" : "Collapse sidebar"}
      </TooltipContent>
    </Tooltip>
  );
});
SidebarToggle.displayName = "SidebarToggle";
