"use client";

import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { Inbox } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface EmptyStateAction {
  label: string;
  onClick?: () => void;
  href?: string;
  icon?: LucideIcon;
  variant?: ButtonProps["variant"];
}

export interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: LucideIcon;
  icons?: LucideIcon[];
  action?: EmptyStateAction;
  actionLabel?: string;
  onAction?: () => void;
  secondaryAction?: EmptyStateAction;
  className?: string;
  compact?: boolean;
}

/**
 * Restrained dashed-border empty state with subtle 3-card fanning icon stack
 * inspired by `@serafimcloud/empty-state`.
 */
export function EmptyState({
  title,
  description,
  icon,
  icons,
  action,
  actionLabel,
  onAction,
  secondaryAction,
  className,
  compact = false,
}: EmptyStateProps) {
  const resolvedIcons = icons ?? (icon ? [icon] : [Inbox]);
  const stackIcons = resolvedIcons.slice(0, 3);
  const resolvedAction =
    action ?? (actionLabel && onAction ? { label: actionLabel, onClick: onAction } : undefined);
  const CenterIcon = stackIcons[0] ?? Inbox;
  const LeftIcon = stackIcons[1] ?? CenterIcon;
  const RightIcon = stackIcons[2] ?? CenterIcon;

  return (
    <div
      className={cn(
        "group/empty flex flex-col items-center justify-center text-center rounded-xl border border-dashed border-border-strong/80 bg-surface-sunken/35 transition-colors duration-200 hover:bg-surface-sunken/55",
        compact ? "px-5 py-8" : "px-6 py-12",
        className
      )}
    >
      <div className="relative flex items-center justify-center mb-4 h-12 w-24">
        {stackIcons.length > 1 && (
          <>
            <div
              aria-hidden="true"
              className="absolute left-3 size-10 rounded-xl border border-border bg-card shadow-xs flex items-center justify-center text-text-muted -rotate-6 transition-transform duration-200 group-hover/empty:-translate-x-2 group-hover/empty:-rotate-12"
            >
              <LeftIcon className="size-4.5" strokeWidth={1.7} />
            </div>
            <div
              aria-hidden="true"
              className="absolute right-3 size-10 rounded-xl border border-border bg-card shadow-xs flex items-center justify-center text-text-muted rotate-6 transition-transform duration-200 group-hover/empty:translate-x-2 group-hover/empty:rotate-12"
            >
              <RightIcon className="size-4.5" strokeWidth={1.7} />
            </div>
          </>
        )}
        <div className="relative z-10 size-11 rounded-xl border border-border-strong bg-card shadow-xs flex items-center justify-center text-foreground transition-transform duration-200 group-hover/empty:-translate-y-0.5">
          <CenterIcon className="size-5" strokeWidth={1.75} />
        </div>
      </div>

      <h3 className="text-[15px] font-semibold text-foreground tracking-[-0.01em] max-w-md">
        {title}
      </h3>
      {description && (
        <p className="mt-1.5 text-[13.5px] text-text-muted leading-relaxed max-w-md">
          {description}
        </p>
      )}

      {(resolvedAction || secondaryAction) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {resolvedAction && <ActionButton item={resolvedAction} defaultVariant="outline" />}
          {secondaryAction && (
            <ActionButton item={secondaryAction} defaultVariant="ghost" />
          )}
        </div>
      )}
    </div>
  );
}

function ActionButton({
  item,
  defaultVariant,
}: {
  item: EmptyStateAction;
  defaultVariant: ButtonProps["variant"];
}) {
  const Icon = item.icon;
  const content = (
    <>
      {Icon && <Icon className="size-4" strokeWidth={1.75} />}
      <span>{item.label}</span>
    </>
  );

  if (item.href) {
    return (
      <Button asChild size="sm" variant={item.variant ?? defaultVariant}>
        <a href={item.href}>{content}</a>
      </Button>
    );
  }

  return (
    <Button
      type="button"
      size="sm"
      variant={item.variant ?? defaultVariant}
      onClick={item.onClick}
    >
      {content}
    </Button>
  );
}
