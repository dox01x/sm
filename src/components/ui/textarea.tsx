import * as React from "react"

import { cn } from "@/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex min-h-[96px] w-full rounded-[6px] border border-[#CFC9BC] bg-white text-[#1C2321] px-3 py-2.5 text-[16px] transition-colors placeholder:text-[#66706B] outline-none focus:outline-none focus:border-[#155E47] focus-visible:outline-none focus-visible:border-[#155E47] disabled:cursor-not-allowed disabled:bg-[#F1EEE7] disabled:text-[#8A918D] shadow-none",
        "aria-invalid:border-[#B3382C]",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
