"use client";

import * as React from "react";
import { XIcon } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";

import { cn } from "@/lib/utils";

const DRAWER_SIZE_CLASSES = {
  sm: "sm:max-w-[400px]",
  md: "sm:max-w-[520px]",
  lg: "sm:max-w-[680px]",
  xl: "sm:max-w-[820px]",
  "2xl": "sm:max-w-[960px]",
} as const;

export type DrawerSize = keyof typeof DRAWER_SIZE_CLASSES;
export type DrawerSide = "right" | "left";

function Drawer({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="drawer" {...props} />;
}

function DrawerTrigger({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="drawer-trigger" {...props} />;
}

function DrawerClose({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="drawer-close" {...props} />;
}

function DrawerOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="drawer-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-[var(--overlay)] backdrop-blur-[2px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 duration-200",
        className
      )}
      {...props}
    />
  );
}

function DrawerContent({
  className,
  children,
  side = "right",
  size = "lg",
  showCloseButton = true,
  onCloseAutoFocus,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  side?: DrawerSide;
  size?: DrawerSize;
  showCloseButton?: boolean;
}) {
  return (
    <DialogPrimitive.Portal data-slot="drawer-portal">
      <DrawerOverlay />
      <DialogPrimitive.Content
        data-slot="drawer-content"
        data-side={side}
        onCloseAutoFocus={(e) => {
          if (typeof document !== "undefined") {
            document.body.style.pointerEvents = "";
          }
          onCloseAutoFocus?.(e);
        }}
        className={cn(
          "fixed inset-y-0 z-50 flex h-full w-full flex-col bg-card text-card-foreground border-border shadow-[var(--shadow-modal)] outline-none",
          "data-[state=open]:animate-in data-[state=closed]:animate-out duration-250 ease-[cubic-bezier(0.32,0.72,0,1)]",
          side === "right"
            ? "right-0 border-l data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right sm:rounded-l-2xl"
            : "left-0 border-r data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left sm:rounded-r-2xl",
          DRAWER_SIZE_CLASSES[size],
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="drawer-close"
            className="absolute top-3 right-3 sm:top-3.5 sm:right-3.5 z-20 inline-flex size-11 sm:size-9 items-center justify-center rounded-lg text-text-muted transition-colors hover:text-foreground hover:bg-surface-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
          >
            <XIcon className="size-4.5" strokeWidth={1.8} />
            <span className="sr-only">Close panel</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

function DrawerHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="drawer-header"
      className={cn(
        "shrink-0 flex flex-col gap-1 px-6 py-4 pr-14 border-b border-border bg-card",
        className
      )}
      {...props}
    />
  );
}

function DrawerBody({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="drawer-body"
      className={cn("flex-1 overflow-y-auto thin-scrollbar px-6 py-5", className)}
      {...props}
    />
  );
}

function DrawerFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="drawer-footer"
      className={cn(
        "shrink-0 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 px-6 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-border bg-surface-sunken/50",
        className
      )}
      {...props}
    />
  );
}

function DrawerTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="drawer-title"
      className={cn(
        "text-[17px] leading-snug font-bold text-foreground tracking-[-0.015em]",
        className
      )}
      {...props}
    />
  );
}

function DrawerDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="drawer-description"
      className={cn("text-[13px] text-text-muted leading-relaxed", className)}
      {...props}
    />
  );
}

export {
  Drawer,
  DrawerTrigger,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerBody,
  DrawerFooter,
  DrawerTitle,
  DrawerDescription,
};
