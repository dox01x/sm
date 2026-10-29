import * as React from "react"

import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "flex h-[44px] w-full min-w-0 rounded-[6px] border border-[#CFC9BC] bg-white text-[#1C2321] px-3 text-[16px] transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-[#66706B] outline-none focus:outline-none focus:border-[#155E47] focus-visible:outline-none focus-visible:border-[#155E47] disabled:cursor-not-allowed disabled:bg-[#F1EEE7] disabled:text-[#8A918D] shadow-none",
        "aria-invalid:border-[#B3382C]",
        className
      )}
      {...props}
    />
  )
}

export { Input }
