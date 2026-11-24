import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type PageHeaderProps = {
  icon?: LucideIcon;
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  breadcrumb?: React.ReactNode;
  className?: string;
};

export function PageHeader({
  icon: Icon,
  title,
  subtitle,
  badge,
  actions,
  breadcrumb,
  className,
}: PageHeaderProps) {
  return (
    <header className={cn("mb-6 pb-4 border-b border-border", className)}>
      {breadcrumb && (
        <div className="mb-1.5 text-xs text-text-muted">{breadcrumb}</div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            {Icon && (
              <Icon
                aria-hidden="true"
                className="size-5 text-text-muted shrink-0"
                strokeWidth={1.75}
              />
            )}
            <h1 className="text-[clamp(1.25rem,1.8vw,1.55rem)] font-bold text-foreground leading-[1.2] tracking-[-0.025em]">
              {title}
            </h1>
            {badge}
          </div>
          {subtitle && (
            <p className="text-text-muted text-[13.5px] mt-1.5 leading-relaxed max-w-[70ch]">
              {subtitle}
            </p>
          )}
        </div>

        {actions && (
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {actions}
          </div>
        )}
      </div>
    </header>
  );
}
