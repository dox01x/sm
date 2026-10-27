"use client"

import * as React from "react"
import { CheckIcon } from "lucide-react"
import { Checkbox as CheckboxPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

function Checkbox({
  className,
  ...props
}: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        "peer size-[20px] shrink-0 rounded-[4px] border border-[#CFC9BC] bg-white transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#155E47] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-[#F1EEE7] disabled:text-[#8A918D] data-[state=checked]:border-[#155E47] data-[state=checked]:bg-[#155E47] data-[state=checked]:text-white shadow-none",
        className
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="grid place-content-center text-current"
      >
        <CheckIcon className="size-3.5 stroke-[2.5]" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}

export { Checkbox }
