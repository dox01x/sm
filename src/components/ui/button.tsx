import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-[color,background-color,border-color,box-shadow,transform,opacity] duration-150 ease-[var(--ease)] motion-safe:active:scale-[0.985] disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring cursor-pointer select-none",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground border border-primary/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_1px_2px_rgba(20,20,22,0.08)] hover:bg-primary-hover active:bg-primary-active",
        primary:
          "bg-primary text-primary-foreground border border-primary/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_1px_2px_rgba(20,20,22,0.08)] hover:bg-primary-hover active:bg-primary-active",
        secondary:
          "bg-secondary text-secondary-foreground border border-border hover:bg-secondary-hover active:bg-border/80 shadow-none",
        outline:
          "bg-card border border-input text-foreground hover:bg-surface-hover hover:border-border-strong shadow-xs",
        ghost:
          "bg-transparent border border-transparent text-text-secondary hover:text-foreground hover:bg-surface-hover",
        destructive:
          "bg-destructive text-destructive-foreground border border-transparent shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_1px_2px_rgba(20,20,22,0.08)] hover:bg-[var(--error-hover)]",
        danger:
          "bg-destructive text-destructive-foreground border border-transparent shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_1px_2px_rgba(20,20,22,0.08)] hover:bg-[var(--error-hover)]",
        "danger-secondary":
          "bg-card border border-[var(--danger-border)] text-[var(--danger-text)] hover:bg-[var(--danger-bg)]",
        link: "text-primary hover:underline p-0 h-auto min-w-0 font-medium motion-safe:active:scale-100",
      },
      size: {
        default: "h-9.5 min-w-[76px] px-4 text-[13.5px]",
        md: "h-9.5 min-w-[76px] px-4 text-[13.5px]",
        sm: "h-8.5 min-w-[68px] px-3 text-[13px]",
        xs: "h-7.5 px-2.5 text-xs rounded-md",
        lg: "h-11 min-w-[92px] px-5 text-[14.5px]",
        icon: "size-9.5 min-w-0 p-0",
        "icon-sm": "size-8.5 min-w-0 p-0 [&_svg]:size-4",
        "icon-xs": "size-7.5 min-w-0 p-0 rounded-md [&_svg]:size-3.5",
        "icon-lg": "size-11 min-w-0 p-0",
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
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : "button";

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  };

export { Button, buttonVariants };
