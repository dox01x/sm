"use client";

import * as React from "react";
import { usePathname } from "next/navigation";

/**
 * Doherty Threshold (<400ms perceived responsiveness) route progress bar.
 * Starts immediately on internal link clicks so navigation feedback registers
 * within 16ms, and completes cleanly once the new route mounts.
 */
export function RouteProgressBar() {
  const pathname = usePathname();
  const [state, setState] = React.useState<"idle" | "loading" | "finishing">("idle");
  const finishTimerRef = React.useRef<number | null>(null);
  const safetyTimerRef = React.useRef<number | null>(null);
  const prevPathRef = React.useRef(pathname);

  const clearTimers = React.useCallback(() => {
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    if (safetyTimerRef.current !== null) {
      window.clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
  }, []);

  // Complete immediately when pathname changes
  React.useEffect(() => {
    if (prevPathRef.current !== pathname) {
      prevPathRef.current = pathname;
      clearTimers();
      setState((current) => {
        if (current === "idle") return "idle";
        finishTimerRef.current = window.setTimeout(() => {
          setState("idle");
          finishTimerRef.current = null;
        }, 220);
        return "finishing";
      });
    }
  }, [pathname, clearTimers]);

  // Listen for internal anchor navigation clicks to provide instant visual acknowledgement
  React.useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target as HTMLElement | null;
      const anchor = target?.closest<HTMLAnchorElement>("a[href]");
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const hrefAttr = anchor.getAttribute("href");
      if (!hrefAttr || hrefAttr.startsWith("#") || hrefAttr.startsWith("mailto:") || hrefAttr.startsWith("tel:")) {
        return;
      }

      try {
        const nextUrl = new URL(anchor.href, window.location.href);
        if (nextUrl.origin !== window.location.origin) return;
        if (nextUrl.pathname === window.location.pathname && nextUrl.search === window.location.search) {
          return;
        }
      } catch {
        return;
      }

      clearTimers();
      setState("loading");
      // Never leave a stuck bar if a navigation is cancelled or intercepted
      safetyTimerRef.current = window.setTimeout(() => {
        setState("idle");
        safetyTimerRef.current = null;
      }, 6000);
    };

    document.addEventListener("click", handleClick, true);
    return () => {
      document.removeEventListener("click", handleClick, true);
      clearTimers();
    };
  }, [clearTimers]);

  if (state === "idle") return null;

  return (
    <div
      aria-hidden="true"
      data-slot="route-progress"
      data-state={state}
      className="pointer-events-none fixed inset-x-0 top-0 z-[90] h-[2.5px] overflow-hidden"
    >
      <div
        className={
          state === "finishing"
            ? "h-full w-full bg-primary opacity-0 transition-[transform,opacity] duration-200 ease-out"
            : "ux-route-progress-bar h-full w-full origin-left bg-primary"
        }
      />
    </div>
  );
}
