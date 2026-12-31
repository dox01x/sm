import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "relative inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-[color,background-color,border-color,transform,opacity] duration-130 ease-[var(--ease)] [@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-px motion-safe:active:translate-y-px motion-safe:active:scale-[0.975] disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring cursor-pointer select-none",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground border border-transparent hover:bg-primary-hover active:bg-primary-active disabled:bg-secondary disabled:text-text-muted disabled:border-border disabled:opacity-100",
        primary:
          "bg-primary text-primary-foreground border border-transparent hover:bg-primary-hover active:bg-primary-active disabled:bg-secondary disabled:text-text-muted disabled:border-border disabled:opacity-100",
        secondary:
          "bg-secondary text-secondary-foreground border border-border hover:bg-secondary-hover active:bg-border/80",
        outline:
          "bg-card border border-input text-foreground hover:border-[var(--link)] hover:text-[var(--link)] hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)]",
        ghost:
          "bg-transparent border border-transparent text-text-secondary hover:text-foreground hover:bg-surface-hover",
        destructive:
          "bg-destructive text-destructive-foreground border border-transparent hover:bg-[var(--error-hover)]",
        danger:
          "bg-destructive text-destructive-foreground border border-transparent hover:bg-[var(--error-hover)]",
        "danger-secondary":
          "bg-card border border-[var(--danger-border)] text-[var(--danger-text)] hover:bg-[var(--danger-bg)]",
        link: "text-primary hover:underline p-0 h-auto min-h-0 min-w-0 font-medium [@media(hover:hover)_and_(pointer:fine)]:hover:translate-y-0 motion-safe:active:translate-y-0 motion-safe:active:scale-100",
      },
      size: {
        default: "min-h-[44px] sm:min-h-0 h-11 sm:h-9.5 min-w-[76px] px-4 text-[14px]",
        md: "min-h-[44px] sm:min-h-0 h-11 sm:h-9.5 min-w-[76px] px-4 text-[14px]",
        sm: "min-h-[44px] sm:min-h-0 h-11 sm:h-8.5 min-w-[68px] px-3 text-[13.5px]",
        xs: "min-h-[38px] sm:min-h-0 h-9.5 sm:h-8 px-2.5 text-[13px] rounded-md after:content-[''] after:absolute after:-inset-y-1 after:inset-x-0 sm:after:inset-0",
        lg: "min-h-[48px] h-12 min-w-[96px] px-6 text-[15px]",
        icon: "min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 size-11 sm:size-9.5 p-0",
        "icon-sm": "min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 size-11 sm:size-8.5 p-0 [&_svg]:size-4",
        "icon-xs": "min-h-[38px] min-w-[38px] sm:min-h-0 sm:min-w-0 size-9.5 sm:size-8 p-0 rounded-md [&_svg]:size-3.5 after:content-[''] after:absolute after:-inset-1 sm:after:inset-0",
        "icon-lg": "size-12 min-w-0 p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  confirmed = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    /** Triggers a single-shot confirmation pulse micro-interaction. */
    confirmed?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : "button";

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      data-confirmed={confirmed ? "true" : undefined}
      className={cn(
        buttonVariants({ variant, size, className }),
        confirmed && "ux-pulse-confirm"
      )}
      {...props}
    />
  );
}

export type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    confirmed?: boolean;
  };

export { Button, buttonVariants };
