import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type PageHeaderProps = {
    icon?: LucideIcon;
    iconBg?: string;
    iconColor?: string;
    title: string;
    subtitle?: string;
    badge?: React.ReactNode;
    actions?: React.ReactNode;
    breadcrumb?: React.ReactNode;
    className?: string;
};

export function PageHeader({
    icon: Icon,
    iconBg,
    iconColor,
    title,
    subtitle,
    badge,
    actions,
    breadcrumb,
    className,
}: PageHeaderProps) {
    return (
        <div className={cn("mb-6 pb-4 border-b border-[#E3DFD6]", className)}>
            {/* Optional Breadcrumb */}
            {breadcrumb && (
                <div className="mb-2 text-xs text-[#66706B]">
                    {breadcrumb}
                </div>
            )}

            {/* Signature Detail: 40px × 3px Green Accent Bar (sharp corners) */}
            <div className="w-[40px] h-[3px] bg-[#155E47] mb-2" />

            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                        {Icon && (
                            <div
                                className={cn(
                                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-md",
                                    iconBg ?? "bg-primary/10",
                                    iconColor ?? "text-primary"
                                )}
                            >
                                <Icon className="h-5 w-5" />
                            </div>
                        )}
                        <h1 className="font-serif text-[24px] sm:text-[28px] font-semibold text-[#1C2321] leading-[1.35] tracking-tight">
                            {title}
                        </h1>
                        {badge}
                    </div>
                    {subtitle && (
                        <p className="text-[#66706B] text-[14px] mt-1 leading-normal max-w-3xl">
                            {subtitle}
                        </p>
                    )}
                </div>

                {actions && (
                    <div className="flex items-center gap-3 shrink-0 flex-wrap pt-1 sm:pt-0">
                        {actions}
                    </div>
                )}
            </div>
        </div>
    );
}
