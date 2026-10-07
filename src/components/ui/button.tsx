import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[6px] font-medium transition-colors duration-120 disabled:pointer-events-none disabled:bg-[#E9E6DE] disabled:text-[#8A918D] disabled:cursor-not-allowed [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-[#155E47] focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer select-none",
  {
    variants: {
      variant: {
        default:
          "bg-[#155E47] text-white hover:bg-[#104A38] active:bg-[#0C3A2C]",
        primary:
          "bg-[#155E47] text-white hover:bg-[#104A38] active:bg-[#0C3A2C]",
        secondary:
          "bg-white border border-[#CFC9BC] text-[#1C2321] hover:bg-[#F1EEE7]",
        outline:
          "bg-white border border-[#CFC9BC] text-[#1C2321] hover:bg-[#F1EEE7]",
        ghost:
          "bg-transparent border-transparent text-[#155E47] hover:bg-[#E4EFE9]",
        destructive:
          "bg-[#B3382C] text-white hover:bg-[#962E24]",
        danger:
          "bg-[#B3382C] text-white hover:bg-[#962E24]",
        "danger-secondary":
          "bg-white border border-[#EBBDB6] text-[#A32D22] hover:bg-[#FBE9E6]",
        link:
          "text-[#155E47] hover:underline p-0 h-auto min-w-0 font-medium",
      },
      size: {
        default: "h-[44px] min-w-[80px] px-4 text-[15px]",
        md: "h-[44px] min-w-[80px] px-4 text-[15px]",
        sm: "h-[36px] min-w-[72px] px-3 text-[14px]",
        xs: "h-[32px] px-2.5 text-[13px]",
        lg: "h-[48px] min-w-[96px] px-6 text-[15px]",
        icon: "size-[44px] min-w-0 p-0",
        "icon-sm": "size-[36px] min-w-0 p-0 [&_svg]:size-4",
        "icon-xs": "size-[32px] min-w-0 p-0 [&_svg]:size-3.5",
        "icon-lg": "size-[48px] min-w-0 p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
