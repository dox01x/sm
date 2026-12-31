"use client";

import * as React from "react";
import { useEffect, useState } from "react";
import { XIcon } from "lucide-react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { SlideDrawer } from "@/components/motion/slide-drawer";
import { cn } from "@/lib/utils";

interface CredenzaContextValue {
  isMobile: boolean;
  open: boolean;
  onOpenChange?: (open: boolean) => void;
}

const CredenzaContext = React.createContext<CredenzaContextValue>({
  isMobile: false,
  open: false,
});

function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const mql = window.matchMedia("(max-width: 639px)");
    const update = () => setIsMobile(mql.matches);
    update();
    mql.addEventListener("change", update);
    return () => mql.removeEventListener("change", update);
  }, []);

  return isMobile;
}

export interface CredenzaProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
}

/**
 * Responsive modal container inspired by 21st.dev (@redpangilinan/credenza).
 * Renders as a centered Dialog on desktop (>= 640px) and a thumb-friendly
 * bottom sheet drawer on mobile (< 640px).
 */
export function Credenza({ open, onOpenChange, children }: CredenzaProps) {
  const isMobile = useIsMobileViewport();
  const isOpen = Boolean(open);

  return (
    <CredenzaContext.Provider value={{ isMobile, open: isOpen, onOpenChange }}>
      {isMobile ? (
        <CredenzaMobileRoot open={isOpen} onOpenChange={onOpenChange}>
          {children}
        </CredenzaMobileRoot>
      ) : (
        <Dialog open={open} onOpenChange={onOpenChange}>
          {children}
        </Dialog>
      )}
    </CredenzaContext.Provider>
  );
}

function CredenzaMobileRoot({
  children,
}: {
  open: boolean;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
}) {
  return <>{children}</>;
}

export function CredenzaTrigger({
  children,
  ...props
}: React.ComponentProps<typeof DialogTrigger>) {
  const { isMobile, onOpenChange } = React.useContext(CredenzaContext);
  if (isMobile) {
    if (React.isValidElement<{ onClick?: React.MouseEventHandler }>(children)) {
      const existingOnClick = children.props.onClick;
      return React.cloneElement(children, {
        onClick: (e: React.MouseEvent) => {
          existingOnClick?.(e);
          onOpenChange?.(true);
        },
      });
    }
    return (
      <button
        type="button"
        onClick={() => onOpenChange?.(true)}
        className="inline-flex"
      >
        {children}
      </button>
    );
  }
  return <DialogTrigger {...props}>{children}</DialogTrigger>;
}

export function CredenzaClose({
  children,
  className,
  onClick,
  ...props
}: React.ComponentProps<typeof DialogClose>) {
  const { isMobile, onOpenChange } = React.useContext(CredenzaContext);
  if (isMobile) {
    return (
      <button
        type="button"
        onClick={(e) => {
          onClick?.(e as unknown as React.MouseEvent<HTMLButtonElement>);
          onOpenChange?.(false);
        }}
        className={className}
      >
        {children}
      </button>
    );
  }
  return (
    <DialogClose className={className} onClick={onClick} {...props}>
      {children}
    </DialogClose>
  );
}

export function CredenzaContent({
  className,
  children,
  ...props
}: React.ComponentProps<typeof DialogContent> & { open?: boolean }) {
  const { isMobile, open, onOpenChange } = React.useContext(CredenzaContext);

  if (isMobile) {
    return (
      <SlideDrawer
        open={props.open ?? open}
        onOpenChange={onOpenChange}
        side="bottom"
        className={cn(
          "rounded-t-2xl px-5 pt-2 pb-[calc(1.25rem+env(safe-area-inset-bottom))] max-h-[88dvh]",
          className
        )}
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-border-strong" aria-hidden="true" />
        <button
          type="button"
          onClick={() => onOpenChange?.(false)}
          aria-label="Close"
          className="absolute top-2.5 right-2.5 inline-flex size-11 items-center justify-center rounded-lg text-text-muted hover:text-foreground hover:bg-surface-hover cursor-pointer"
        >
          <XIcon className="size-4" />
        </button>
        <div className="space-y-4">{children}</div>
      </SlideDrawer>
    );
  }

  return (
    <DialogContent className={className} {...props}>
      {children}
    </DialogContent>
  );
}

export function CredenzaHeader({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const { isMobile } = React.useContext(CredenzaContext);
  if (isMobile) {
    return (
      <div
        className={cn("flex flex-col gap-1 text-left pr-8", className)}
        {...props}
      />
    );
  }
  return <DialogHeader className={className} {...props} />;
}

export function CredenzaFooter({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const { isMobile } = React.useContext(CredenzaContext);
  if (isMobile) {
    return (
      <div
        className={cn("flex flex-col-reverse gap-2 pt-2", className)}
        {...props}
      />
    );
  }
  return <DialogFooter className={className} {...props} />;
}

export function CredenzaTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogTitle>) {
  const { isMobile } = React.useContext(CredenzaContext);
  if (isMobile) {
    return (
      <h2
        className={cn(
          "text-base font-semibold leading-snug text-foreground tracking-[-0.015em]",
          className
        )}
        {...props}
      />
    );
  }
  return <DialogTitle className={className} {...props} />;
}

export function CredenzaDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogDescription>) {
  const { isMobile } = React.useContext(CredenzaContext);
  if (isMobile) {
    return (
      <p
        className={cn("text-xs text-text-muted leading-relaxed", className)}
        {...props}
      />
    );
  }
  return <DialogDescription className={className} {...props} />;
}
