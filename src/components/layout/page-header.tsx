import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type PageHeaderProps = {
    icon: LucideIcon;
    iconBg?: string;
    iconColor?: string;
    title: string;
    subtitle?: string;
    badge?: React.ReactNode;
    actions?: React.ReactNode;
    className?: string;
};

export function PageHeader({
    icon: Icon,
    iconColor,
    title,
    subtitle,
    badge,
    actions,
    className,
}: PageHeaderProps) {
    return (
        <div className={cn("flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5 pb-3 border-b border-border/60", className)}>
            <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                    {Icon && (
                        <Icon className={cn("h-4.5 w-4.5 text-muted-foreground shrink-0", iconColor)} strokeWidth={1.8} />
                    )}
                    <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-foreground truncate">
                        {title}
                    </h1>
                    {badge}
                </div>
                {subtitle && (
                    <p className="text-muted-foreground text-xs sm:text-[13px] mt-0.5 leading-normal">
                        {subtitle}
                    </p>
                )}
            </div>
            {actions && (
                <div className="flex items-center gap-2 shrink-0 flex-wrap pt-0.5 sm:pt-0">
                    {actions}
                </div>
            )}
        </div>
    );
}
