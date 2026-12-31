"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";

const CommandPaletteModal = dynamic(
  () =>
    import("@/components/layout/command-palette-modal").then(
      (m) => m.CommandPaletteModal
    ),
  { ssr: false }
);

export const OPEN_COMMAND_PALETTE_EVENT = "open-command-palette";

export function openCommandPalette() {
  window.dispatchEvent(new CustomEvent(OPEN_COMMAND_PALETTE_EVENT));
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);

  const openModal = () => {
    setHasOpened(true);
    setOpen(true);
  };

  useEffect(() => {
    const onCustom = () => {
      setHasOpened(true);
      setOpen(true);
    };
    window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, onCustom);
    return () =>
      window.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, onCustom);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setHasOpened(true);
        setOpen((prev) => !prev);
        return;
      }
      if (e.key === "Escape" && open && !e.defaultPrevented) {
        setOpen(false);
        return;
      }
      if (
        e.key === "/" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !isTyping &&
        !open
      ) {
        e.preventDefault();
        openModal();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!hasOpened) return null;

  return <CommandPaletteModal open={open} onOpenChange={setOpen} />;
}

export function SearchTrigger({ className }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={openCommandPalette}
      aria-label="Search"
      className={cn(
        "flex h-10 w-56 xl:w-72 items-center gap-2 rounded-lg border border-border-strong bg-card px-3 text-[13.5px] text-text-muted",
        "transition-colors hover:border-[var(--link)] hover:text-foreground hover:bg-surface-hover",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
        className
      )}
    >
      <Search className="size-3.5 shrink-0 text-text-muted" aria-hidden="true" />
      <span className="truncate">Search</span>
      <kbd className="ml-auto hidden xl:inline-flex items-center gap-0.5 select-none rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[12.5px] text-text-muted">
        ⌘K
      </kbd>
    </button>
  );
}

export function MobileSearchTrigger() {
  return (
    <button
      type="button"
      onClick={openCommandPalette}
      aria-label="Search"
      className="flex size-11 sm:size-10 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-[var(--accent)] hover:text-[var(--link)] focus:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer shrink-0"
    >
      <Search size={17} strokeWidth={1.8} aria-hidden="true" />
    </button>
  );
}
