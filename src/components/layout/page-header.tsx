import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type PageHeaderProps = {
  /** Retained for backward compatibility with existing module callers. */
  icon?: LucideIcon;
  leading?: React.ReactNode;
  title: string;
  subtitle?: string;
  meta?: React.ReactNode;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  actionsClassName?: string;
  breadcrumb?: React.ReactNode;
  className?: string;
};

/**
 * Canonical Editorial Masthead (`DESIGN.md` — "The Orderly Academy").
 * Renders the Young Serif `gw-display` page heading paired with contextual
 * metadata/subtitle and responsive right-aligned action controls.
 */
export function PageHeader({
  icon: _icon,
  leading,
  title,
  subtitle,
  meta,
  badge,
  actions,
  actionsClassName,
  breadcrumb,
  className,
}: PageHeaderProps) {
  void _icon;

  return (
    <header className={cn("mb-6 pb-5 border-b border-border ux-mask-reveal", className)}>
      {breadcrumb && (
        <div className="mb-2 text-[13px] text-text-muted">{breadcrumb}</div>
      )}

      <div className="flex flex-col xl:flex-row xl:items-end xl:justify-between gap-4">
        <div className="min-w-0 flex-1 flex items-start sm:items-center gap-4">
          {leading && <div className="shrink-0">{leading}</div>}
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="gw-display text-[28px] sm:text-[34px] leading-[1.1] text-foreground">
                {title}
              </h1>
              {badge}
            </div>
            {meta ? (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13.5px] sm:text-[14px] text-text-secondary tabular-nums">
                {meta}
              </div>
            ) : (
              subtitle && (
                <p className="text-[14px] text-text-secondary leading-relaxed max-w-[70ch] tabular-nums">
                  {subtitle}
                </p>
              )
            )}
          </div>
        </div>

        {actions && (
          <div
            className={cn(
              "flex flex-wrap items-center gap-2.5 shrink-0",
              actionsClassName
            )}
          >
            {actions}
          </div>
        )}
      </div>
    </header>
  );
}
