"use client"

import * as React from "react"
import { LayoutGroup, motion, useReducedMotion } from "framer-motion"
import { Tabs as TabsPrimitive } from "radix-ui"
import { SPRING_GENTLE } from "@/components/motion/tokens"
import { cn } from "@/lib/utils"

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
          "flex gap-4",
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
  const { groupId, orientation } = React.useContext(TabsContext)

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

  return (
    <TabsListContext.Provider value={{ variant }}>
      <LayoutGroup id={groupId}>
        <TabsPrimitive.List
          data-slot="tabs-list"
          data-variant={variant}
          className={cn(
            "relative flex overflow-x-auto overflow-y-hidden no-scrollbar",
            variant === "vertical"
              ? "flex-row md:flex-col items-stretch gap-1 border-b md:border-b-0 md:border-r border-border pb-2 md:pb-0 md:pr-3"
              : variant === "pill" || variant === "segment"
                ? "items-center bg-surface-sunken p-1 rounded-lg gap-0.5 border border-border/70"
                : "items-center w-full gap-5 border-b border-border text-text-secondary h-[42px] p-0 bg-transparent",
            className
          )}
          {...props}
        >
          {children}
        </TabsPrimitive.List>
      </LayoutGroup>
    </TabsListContext.Provider>
  )
}

function TabsTrigger({
  className,
  children,
  value,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  const { activeValue, groupId } = React.useContext(TabsContext)
  const { variant } = React.useContext(TabsListContext)
  const prefersReducedMotion = useReducedMotion()

  const isKnownActive = activeValue !== undefined && activeValue === value

  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      value={value}
      className={cn(
        "group/tab relative z-10 inline-flex items-center justify-center gap-2 whitespace-nowrap text-[13.5px] font-medium transition-colors duration-150 cursor-pointer select-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        variant === "vertical"
          ? "justify-start h-9 px-3 rounded-lg text-text-secondary hover:text-foreground hover:bg-surface-hover data-[state=active]:text-foreground data-[state=active]:font-semibold"
          : variant === "pill" || variant === "segment"
            ? "h-8 px-3 rounded-md text-text-secondary hover:text-foreground data-[state=active]:text-foreground data-[state=active]:font-semibold"
            : "h-[42px] px-1 text-text-secondary hover:text-foreground data-[state=active]:text-foreground data-[state=active]:font-semibold",
        activeValue === undefined &&
          (variant === "pill" || variant === "segment"
            ? "data-[state=active]:bg-card data-[state=active]:shadow-xs"
            : variant === "vertical"
              ? "data-[state=active]:bg-card data-[state=active]:border data-[state=active]:border-border"
              : "data-[state=active]:border-b-2 data-[state=active]:border-primary"),
        className
      )}
      {...props}
    >
      {isKnownActive && variant === "pill" && (
        prefersReducedMotion ? (
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-md bg-card border border-border/80 shadow-xs pointer-events-none z-0"
          />
        ) : (
          <motion.span
            layoutId={`${groupId}-pill`}
            aria-hidden="true"
            transition={SPRING_GENTLE}
            className="absolute inset-0 rounded-md bg-card border border-border/80 shadow-xs pointer-events-none z-0"
          />
        )
      )}

      {isKnownActive && variant === "segment" && (
        prefersReducedMotion ? (
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-md bg-card border border-border shadow-xs pointer-events-none z-0"
          />
        ) : (
          <motion.span
            layoutId={`${groupId}-segment`}
            aria-hidden="true"
            transition={SPRING_GENTLE}
            className="absolute inset-0 rounded-md bg-card border border-border shadow-xs pointer-events-none z-0"
          />
        )
      )}

      {isKnownActive && variant === "underline" && (
        prefersReducedMotion ? (
          <span
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-[2px] bg-primary rounded-full pointer-events-none z-10"
          />
        ) : (
          <motion.span
            layoutId={`${groupId}-underline`}
            aria-hidden="true"
            transition={SPRING_GENTLE}
            className="absolute inset-x-0 bottom-0 h-[2px] bg-primary rounded-full pointer-events-none z-10"
          />
        )
      )}

      {isKnownActive && variant === "vertical" && (
        prefersReducedMotion ? (
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-lg bg-card border border-border/90 shadow-xs pointer-events-none z-0"
          />
        ) : (
          <motion.span
            layoutId={`${groupId}-vertical`}
            aria-hidden="true"
            transition={SPRING_GENTLE}
            className="absolute inset-0 rounded-lg bg-card border border-border/90 shadow-xs pointer-events-none z-0"
          />
        )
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
        "flex-1 outline-none data-[state=active]:animate-in data-[state=active]:fade-in-0 duration-150 ease-out",
        className
      )}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger, TabsContent }
