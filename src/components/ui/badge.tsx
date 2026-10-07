import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center justify-center rounded-[4px] border px-2 h-[24px] text-[13px] font-medium w-fit whitespace-nowrap shrink-0 [&>svg]:size-3 gap-1.5 [&>svg]:pointer-events-none transition-none overflow-hidden leading-none select-none tracking-normal",
  {
    variants: {
      variant: {
        default:
          "bg-[#EEECE6] text-[#4F5A56] border-[#D8D4C9]",
        secondary:
          "bg-[#EEECE6] text-[#4F5A56] border-[#D8D4C9]",
        neutral:
          "bg-[#EEECE6] text-[#4F5A56] border-[#D8D4C9]",
        destructive:
          "bg-[#FBE9E6] text-[#A32D22] border-[#EBBDB6]",
        danger:
          "bg-[#FBE9E6] text-[#A32D22] border-[#EBBDB6]",
        outline:
          "bg-white text-[#1C2321] border-[#CFC9BC]",
        ghost:
          "text-[#4F5A56] border-transparent bg-transparent",
        link:
          "text-[#155E47] border-transparent bg-transparent underline-offset-2 hover:underline",
        success:
          "bg-[#E6F1EA] text-[#1D6B3F] border-[#BBD8C5]",
        warning:
          "bg-[#FBF1DC] text-[#7A4F00] border-[#EBCF93]",
        info:
          "bg-[#E6EEF5] text-[#234E73] border-[#B9CCDD]",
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
