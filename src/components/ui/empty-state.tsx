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
 * Calm institutional empty state with clean border framing and clear recovery action.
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
  const resolvedAction =
    action ?? (actionLabel && onAction ? { label: actionLabel, onClick: onAction } : undefined);
  const CenterIcon = resolvedIcons[0] ?? Inbox;

  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center rounded-2xl border border-border bg-card shadow-[var(--shadow-card)]",
        compact ? "px-5 py-8" : "px-6 py-12",
        className
      )}
    >
      <div className="mb-3.5 size-11 rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] border border-primary/20 flex items-center justify-center">
        <CenterIcon className="size-5" strokeWidth={1.75} aria-hidden="true" />
      </div>

      <h3 className="text-[16px] font-semibold text-foreground tracking-[-0.015em] max-w-md">
        {title}
      </h3>
      {description && (
        <p className="mt-1.5 text-[14px] text-text-secondary leading-relaxed max-w-md text-pretty">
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
