"use client"

import * as React from "react"
import { Tabs as TabsPrimitive } from "radix-ui"
import { cn } from "@/lib/utils"
import { useRubberBand } from "@/components/motion/ux-primitives"

export type TabsIndicatorVariant = "auto" | "underline" | "pill" | "segment" | "vertical" | "none"

interface TabsContextValue {
  activeValue?: string
  groupId: string
  orientation: "horizontal" | "vertical"
}

const TabsContext = React.createContext<TabsContextValue>({
  activeValue: undefined,
  groupId: "tabs",
  orientation: "horizontal",
})

const TabsListContext = React.createContext<{
  variant: Exclude<TabsIndicatorVariant, "auto">
}>({
  variant: "underline",
})

function Tabs({
  className,
  value,
  defaultValue,
  onValueChange,
  orientation = "horizontal",
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  const instanceId = React.useId()
  const [uncontrolledValue, setUncontrolledValue] = React.useState<string | undefined>(
    defaultValue
  )
  const activeValue = value !== undefined ? value : uncontrolledValue

  const handleValueChange = React.useCallback(
    (nextValue: string) => {
      if (value === undefined) {
        setUncontrolledValue(nextValue)
      }
      onValueChange?.(nextValue)
    },
    [value, onValueChange]
  )

  return (
    <TabsContext.Provider
      value={{
        activeValue,
        groupId: `tabs-${instanceId}`,
        orientation: orientation === "vertical" ? "vertical" : "horizontal",
      }}
    >
      <TabsPrimitive.Root
        data-slot="tabs"
        orientation={orientation}
        value={value}
        defaultValue={defaultValue}
        onValueChange={handleValueChange}
        className={cn(
          "flex gap-4 min-w-0",
          orientation === "vertical" ? "flex-col md:flex-row md:items-start" : "flex-col",
          className
        )}
        {...props}
      />
    </TabsContext.Provider>
  )
}

interface TabsListProps extends React.ComponentProps<typeof TabsPrimitive.List> {
  indicatorVariant?: TabsIndicatorVariant
}

function TabsList({
  className,
  children,
  indicatorVariant = "auto",
  ...props
}: TabsListProps) {
  const { orientation } = React.useContext(TabsContext)

  const variant = React.useMemo<Exclude<TabsIndicatorVariant, "auto">>(() => {
    if (indicatorVariant !== "auto") return indicatorVariant
    if (orientation === "vertical") return "vertical"
    const c = className || ""
    if (
      c.includes("bg-muted") ||
      c.includes("bg-surface-sunken") ||
      c.includes("grid") ||
      c.includes("rounded-") ||
      c.includes("p-1")
    ) {
      return "pill"
    }
    return "underline"
  }, [indicatorVariant, orientation, className])

  const isGridLayout = Boolean(className?.includes("grid"))
  const isVerticalClass = Boolean(className?.includes("flex-col"))
  const enableHorizontalScroll = variant !== "vertical" && !isGridLayout && !isVerticalClass

  const {
    scrollRef,
    contentRef,
    canScrollStart,
    canScrollEnd,
  } = useRubberBand<HTMLDivElement>({
    axis: "x",
    enabled: enableHorizontalScroll,
  })

  return (
    <TabsListContext.Provider value={{ variant }}>
      <TabsPrimitive.List
        ref={scrollRef}
        data-slot="tabs-list"
        data-variant={variant}
        data-mask-start={enableHorizontalScroll && canScrollStart ? "true" : undefined}
        data-mask-end={enableHorizontalScroll && canScrollEnd ? "true" : undefined}
        className={cn(
          "relative flex no-scrollbar",
          variant === "vertical" || isVerticalClass
            ? "overflow-x-auto lg:overflow-visible"
            : "overflow-x-auto overflow-y-hidden",
          enableHorizontalScroll && "ux-mask-scroll-x",
          variant === "vertical"
            ? "flex-row md:flex-col items-stretch gap-1 border-b md:border-b-0 md:border-r border-border pb-2 md:pb-0 md:pr-3"
            : isVerticalClass
              ? "items-stretch gap-1"
              : variant === "pill" || variant === "segment"
                ? "items-center rounded-lg border border-border-strong bg-background p-1 gap-0.5"
                : "items-center w-full gap-0.5 border-b border-border text-text-secondary h-[44px] sm:h-[42px] p-0 bg-transparent",
          className
        )}
        {...props}
      >
        {!enableHorizontalScroll ? (
          children
        ) : (
          <div ref={contentRef} className="inline-flex items-center gap-0.5 min-w-full">
            {children}
          </div>
        )}
      </TabsPrimitive.List>
    </TabsListContext.Provider>
  )
}

function TabsTrigger({
  className,
  children,
  value,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  const { activeValue } = React.useContext(TabsContext)
  const { variant } = React.useContext(TabsListContext)

  const isKnownActive = activeValue !== undefined && activeValue === value

  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      value={value}
      className={cn(
        "group/tab relative z-10 inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap text-[13.5px] font-medium transition-colors duration-150 cursor-pointer select-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        variant === "vertical"
          ? "justify-start h-9 px-3 rounded-lg text-text-secondary hover:text-[var(--link)] hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] data-[state=active]:text-[var(--accent-foreground)] data-[state=active]:font-semibold"
          : variant === "pill" || variant === "segment"
            ? "h-8 px-3 rounded-md text-text-secondary hover:text-[var(--link)] hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] data-[state=active]:text-primary-foreground data-[state=active]:font-semibold"
            : "h-[42px] px-2.5 rounded-t-md text-text-secondary hover:text-[var(--link)] hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] data-[state=active]:text-foreground data-[state=active]:font-semibold",
        activeValue === undefined &&
        (variant === "pill" || variant === "segment"
          ? "data-[state=active]:bg-primary data-[state=active]:shadow-xs"
          : variant === "vertical"
            ? "data-[state=active]:bg-[var(--primary-tint)]"
            : "data-[state=active]:border-b-2 data-[state=active]:border-primary"),
        className
      )}
      {...props}
    >
      {isKnownActive && variant === "pill" && (
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-md bg-primary shadow-xs pointer-events-none z-0"
        />
      )}

      {isKnownActive && variant === "segment" && (
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-md bg-primary shadow-xs pointer-events-none z-0"
        />
      )}

      {isKnownActive && variant === "underline" && (
        <span
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-[2px] bg-primary rounded-full pointer-events-none z-10"
        />
      )}

      {isKnownActive && variant === "vertical" && (
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-lg bg-[var(--primary-tint)] pointer-events-none z-0"
        />
      )}

      <span className="relative z-10 inline-flex items-center gap-2">
        {children}
      </span>
    </TabsPrimitive.Trigger>
  )
}

function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn(
        "flex-1 min-w-0 outline-none data-[state=active]:ux-mask-reveal",
        className
      )}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger, TabsContent }
