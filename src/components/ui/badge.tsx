import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center justify-center rounded border px-2 py-0.5 text-[11px] font-medium w-fit whitespace-nowrap shrink-0 [&>svg]:size-3 gap-1 [&>svg]:pointer-events-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[2px] transition-colors overflow-hidden leading-tight",
  {
    variants: {
      variant: {
        default: "bg-primary-soft text-primary border-primary/20",
        secondary:
          "bg-secondary-soft text-secondary border-secondary/30",
        destructive:
          "bg-error-soft text-destructive border-destructive/30",
        outline:
          "border-border text-foreground bg-transparent",
        ghost: "text-text-muted border-transparent",
        link: "text-primary hover:opacity-80 border-transparent transition-opacity",
        success: "bg-success-soft text-success border-success/30",
        warning: "bg-warning-soft text-warning border-warning/30",
        info: "bg-info-soft text-info border-info/30",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
