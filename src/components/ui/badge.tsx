import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center justify-center rounded-md border px-2.5 h-6.5 text-[13px] font-medium w-fit whitespace-nowrap shrink-0 [&>svg]:size-3.5 gap-1.5 [&>svg]:pointer-events-none transition-colors duration-150 overflow-hidden leading-none select-none tabular-nums",
  {
    variants: {
      variant: {
        default:
          "bg-[var(--primary-tint)] text-[var(--accent-foreground)] border-primary/20",
        secondary:
          "bg-secondary text-secondary-foreground border-border",
        neutral:
          "bg-[var(--neutral-bg)] text-[var(--neutral-text)] border-[var(--neutral-border)]",
        destructive:
          "bg-[var(--badge-danger-bg)] text-[var(--badge-danger-text)] border-[var(--badge-danger-border)]",
        danger:
          "bg-[var(--badge-danger-bg)] text-[var(--badge-danger-text)] border-[var(--badge-danger-border)]",
        outline:
          "bg-card text-foreground border-border-strong",
        ghost:
          "text-text-secondary border-transparent bg-transparent",
        link:
          "text-primary border-transparent bg-transparent underline-offset-2 hover:underline",
        success:
          "bg-[var(--badge-success-bg)] text-[var(--badge-success-text)] border-[var(--badge-success-border)]",
        warning:
          "bg-[var(--badge-warning-bg)] text-[var(--badge-warning-text)] border-[var(--badge-warning-border)]",
        info:
          "bg-[var(--badge-info-bg)] text-[var(--badge-info-text)] border-[var(--badge-info-border)]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

const DOT_COLOR_MAP: Record<NonNullable<VariantProps<typeof badgeVariants>["variant"]>, string> = {
  default: "bg-primary",
  secondary: "bg-text-muted",
  neutral: "bg-text-muted",
  destructive: "bg-[var(--danger)]",
  danger: "bg-[var(--danger)]",
  outline: "bg-foreground/60",
  ghost: "bg-text-muted",
  link: "bg-primary",
  success: "bg-[var(--success)]",
  warning: "bg-[var(--warning)]",
  info: "bg-[var(--info)]",
}

const STATUS_ICON_MAP = {
  success: CheckCircle2,
  warning: AlertTriangle,
  destructive: AlertCircle,
  danger: AlertCircle,
  info: Info,
} as const

function Badge({
  className,
  variant = "default",
  dot = false,
  withIcon = false,
  asChild = false,
  children,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & {
    asChild?: boolean
    dot?: boolean
    withIcon?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "span"
  const safeVariant = variant ?? "default"
  const StatusIcon =
    withIcon && safeVariant in STATUS_ICON_MAP
      ? STATUS_ICON_MAP[safeVariant as keyof typeof STATUS_ICON_MAP]
      : null

  return (
    <Comp
      data-slot="badge"
      data-variant={safeVariant}
      className={cn(badgeVariants({ variant: safeVariant }), className)}
      {...props}
    >
      {StatusIcon ? (
        <>
          <StatusIcon className="size-3.5 shrink-0" aria-hidden="true" />
          {children}
        </>
      ) : dot ? (
        <>
          <span
            aria-hidden="true"
            className={cn("size-1.5 rounded-full shrink-0", DOT_COLOR_MAP[safeVariant])}
          />
          {children}
        </>
      ) : (
        children
      )}
    </Comp>
  )
}

export { Badge, badgeVariants }
