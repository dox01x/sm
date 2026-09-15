"use client"

import * as React from "react"
import { Tabs as TabsPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

function Tabs({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      className={cn("flex flex-col gap-4", className)}
      {...props}
    />
  )
}

type TabsVariant = "underline" | "pills";

const TabsVariantContext = React.createContext<TabsVariant>("underline");

function TabsList({
  className,
  variant = "underline",
  children,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List> & {
  variant?: TabsVariant;
}) {
  return (
    <TabsVariantContext.Provider value={variant}>
      <TabsPrimitive.List
        data-slot="tabs-list"
        data-variant={variant}
        className={cn(
          variant === "pills"
            ? "bg-muted/60 rounded-lg p-1 h-auto flex w-max md:w-full md:flex-wrap border border-border/70 shadow-none gap-1 overflow-x-auto thin-scrollbar"
            : "inline-flex w-full sm:w-fit items-center gap-1 border-b border-border/80 text-muted-foreground overflow-x-auto thin-scrollbar pb-0.5",
          className
        )}
        {...props}
      >
        {children}
      </TabsPrimitive.List>
    </TabsVariantContext.Provider>
  )
}

function TabsTrigger({
  className,
  variant,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger> & {
  variant?: TabsVariant;
}) {
  const contextVariant = React.useContext(TabsVariantContext);
  const activeVariant = variant ?? contextVariant;

  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      data-variant={activeVariant}
      className={cn(
        "relative inline-flex items-center justify-center gap-2 whitespace-nowrap transition-all duration-150 cursor-pointer select-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        activeVariant === "pills"
          ? "rounded-md text-xs font-semibold px-3.5 py-1.5 data-[state=active]:bg-card data-[state=active]:shadow-xs data-[state=active]:text-foreground text-muted-foreground hover:text-foreground transition-all"
          : "px-3.5 pb-2.5 pt-1.5 text-xs sm:text-[13px] font-medium border-b-2 border-transparent -mb-px text-muted-foreground hover:text-foreground hover:bg-muted/30 rounded-t-md data-[state=active]:text-primary data-[state=active]:border-primary data-[state=active]:font-semibold",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        className
      )}
      {...props}
    />
  )
}

function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn("flex-1 outline-none animate-fade", className)}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger, TabsContent }
