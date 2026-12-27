"use client";

import { useCallback } from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { cn } from "@/lib/utils";

/**
 * Lightweight standalone theme toggle button (zero Supabase/Radix/Header imports).
 * Safe to import on `/portal`, `/login`, `/verify`, and public surfaces.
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
        "relative size-9.5 flex items-center justify-center rounded-lg border border-border bg-card text-text-secondary hover:text-foreground hover:bg-surface-hover transition-colors cursor-pointer shrink-0",
        className
      )}
      aria-label="Toggle color theme"
      title="Toggle light or dark mode"
    >
      <Sun
        size={16}
        strokeWidth={1.75}
        className="dark:hidden"
        aria-hidden="true"
      />
      <Moon
        size={16}
        strokeWidth={1.75}
        className="hidden dark:block"
        aria-hidden="true"
      />
    </button>
  );
}
