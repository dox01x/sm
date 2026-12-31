"use client";

import { useCallback } from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { cn } from "@/lib/utils";

/**
 * Lightweight standalone theme toggle button (zero Supabase/Radix/Header imports).
 * Safe to import on `/portal`, `/login`, `/verify`, and public surfaces.
 * Uses CSS-driven optical blur crossfade between Sun and Moon with zero hydration shift.
 */
export function ThemeToggleButton({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();

  const handleToggle = useCallback(() => {
    setTheme(resolvedTheme === "dark" ? "light" : "dark");
  }, [resolvedTheme, setTheme]);

  return (
    <button
      type="button"
      onClick={handleToggle}
      className={cn(
        "ux-pressable relative size-11 sm:size-9.5 flex items-center justify-center rounded-lg border border-border bg-card text-text-secondary hover:text-foreground hover:bg-surface-hover cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        className
      )}
      aria-label="Toggle color theme"
      title="Toggle light or dark mode"
    >
      <span className="ux-theme-icon size-4" aria-hidden="true">
        <Sun size={16} strokeWidth={1.75} className="ux-theme-icon-sun" />
        <Moon size={16} strokeWidth={1.75} className="ux-theme-icon-moon" />
      </span>
    </button>
  );
}
