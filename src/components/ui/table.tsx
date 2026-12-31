"use client"

import * as React from "react"

import { cn } from "@/lib/utils"
import { useRubberBand } from "@/components/motion/ux-primitives"

export interface TableProps extends React.ComponentProps<"table"> {
  containerClassName?: string
  variant?: "card" | "plain"
  stickyHeader?: boolean
  maxHeight?: string
  density?: "comfortable" | "compact"
}

function Table({
  className,
  containerClassName,
  variant = "card",
  stickyHeader = false,
  maxHeight,
  density = "comfortable",
  ...props
}: TableProps) {
  const {
    scrollRef,
    contentRef,
    canScrollStart,
    canScrollEnd,
  } = useRubberBand<HTMLDivElement>({ axis: "x" })

  return (
    <div
      ref={scrollRef}
      data-slot="table-container"
      data-variant={variant}
      data-sticky={stickyHeader ? "true" : undefined}
      data-density={density}
      data-mask-start={canScrollStart ? "true" : undefined}
      data-mask-end={canScrollEnd ? "true" : undefined}
      style={
        stickyHeader && maxHeight
          ? ({ "--table-max-h": maxHeight } as React.CSSProperties)
          : undefined
      }
      className={cn(
        "relative w-full thin-scrollbar ux-mask-scroll-x ux-focus-stage",
        stickyHeader
          ? "overflow-auto max-h-[var(--table-max-h,70vh)]"
          : "overflow-x-auto",
        variant === "card"
          ? "rounded-2xl border border-border bg-card shadow-[var(--shadow-card)]"
          : "rounded-none border-0 bg-transparent shadow-none",
        containerClassName
      )}
    >
      <div ref={contentRef} className="min-w-full w-max">
        <table
          data-slot="table"
          className={cn(
            "w-full caption-bottom text-sm border-collapse bg-card text-card-foreground",
            variant === "plain" && "bg-transparent",
            variant === "plain" && !stickyHeader && "[&_thead]:bg-transparent",
            stickyHeader && "[&_thead]:sticky [&_thead]:top-0 [&_thead]:z-10 [&_thead]:bg-surface-sunken",
            density === "compact" &&
              "[&_tr]:min-h-[40px] [&_tr]:h-[40px] [&_th]:h-[38px] [&_td]:py-2",
            className
          )}
          {...props}
        />
      </div>
    </div>
  )
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn(
        "border-b border-border bg-surface-sunken/85 select-none",
        className
      )}
      {...props}
    />
  )
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child]:border-0 divide-y divide-border/80", className)}
      {...props}
    />
  )
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "bg-surface-sunken/80 border-t border-border font-semibold text-text-secondary [&>tr]:last:border-b-0",
        className
      )}
      {...props}
    />
  )
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "border-b border-border/80 min-h-[46px] h-[46px] transition-colors duration-150 [tbody>&]:hover:bg-[var(--primary-pale)]/55 dark:[tbody>&]:hover:bg-[var(--accent)]/40 data-[state=selected]:bg-[var(--primary-tint)]",
        className
      )}
      {...props}
    />
  )
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "text-[13px] font-semibold text-text-muted h-[42px] px-4 text-left align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px] first:pl-4 last:pr-4",
        className
      )}
      {...props}
    />
  )
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        "px-4 py-2.5 text-[13.5px] text-card-foreground align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px] first:pl-4 last:pr-4 font-normal tabular-nums",
        className
      )}
      {...props}
    />
  )
}

function TableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("text-text-muted mt-4 text-xs", className)}
      {...props}
    />
  )
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
}
