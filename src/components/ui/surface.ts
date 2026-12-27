/**
 * Canonical Basurhat Model Madrasah Surface & Chrome Tokens (`DESIGN.md` — "The Orderly Academy").
 *
 * Server- and Client-safe pure constants so every public, portal, and staff ERP
 * surface shares identical corner geometry, border contrast, ambient depth, and masthead controls.
 */

export const SURFACE_CARD =
  "rounded-2xl border border-border bg-card text-card-foreground shadow-[var(--shadow-card)]";

export const SURFACE_CARD_HEADER =
  "flex flex-wrap items-center justify-between gap-3 pb-3.5 mb-4 border-b border-border";

export const SURFACE_SECTION_TITLE =
  "text-[17px] font-semibold tracking-[-0.015em] text-foreground leading-snug";

export const SURFACE_META_LABEL =
  "text-[13px] font-semibold text-text-muted leading-[1.4]";

export const SURFACE_CONTROL_BORDER = "border-border-strong";

export const SURFACE_LINK =
  "taste-link min-h-10 sm:min-h-8 text-[13.5px] font-medium text-[var(--link)] hover:text-primary transition-colors after:h-[2.5px]! after:rounded-full after:bg-[var(--link)] after:bottom-1.5! sm:after:bottom-0.5!";

export const SURFACE_MASTHEAD_SELECT =
  "h-11 sm:h-10 rounded-lg border-border-strong bg-card text-[13.5px] font-medium tabular-nums";

export const SURFACE_FILTER_SELECT =
  "h-11 sm:h-10 rounded-lg border-border-strong bg-card text-[13.5px] font-medium tabular-nums";

export const SURFACE_FILTER_SELECT_SM =
  "h-10 sm:h-8.5 rounded-lg border-border-strong bg-card text-[13px] font-medium tabular-nums";

export const SURFACE_MASTHEAD_OUTLINE =
  "h-11 sm:h-10 px-3.5 rounded-lg border-border-strong bg-card gap-1.5 text-[13.5px] font-medium";

export const SURFACE_MASTHEAD_ICON =
  "size-11 sm:size-10 shrink-0 rounded-lg border-border-strong bg-card";

export const SURFACE_MASTHEAD_PRIMARY =
  "h-11 sm:h-10 px-4 rounded-lg gap-1.5 text-[14px] font-semibold";

export const SURFACE_ALERT_DANGER =
  "rounded-2xl border border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-text)]";

export const SURFACE_ALERT_WARNING =
  "rounded-2xl border border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-text)]";

export const SURFACE_ALERT_SUCCESS =
  "rounded-2xl border border-[var(--badge-success-border)] bg-[var(--badge-success-bg)] text-[var(--badge-success-text)]";

export const SURFACE_ALERT_INFO =
  "rounded-2xl border border-[var(--info-border)] bg-[var(--info-bg)] text-[var(--info-text)]";
