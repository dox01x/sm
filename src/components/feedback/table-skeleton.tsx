import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface TableSkeletonProps {
    rows?: number;
    columns?: number;
    className?: string;
}

/** Skeleton placeholder matching the standard data-table layout. */
export function TableSkeleton({ rows = 5, columns = 4, className }: TableSkeletonProps) {
    return (
        <div className={cn("w-full overflow-hidden rounded-lg border border-border shadow-xs", className)} aria-busy="true">
            <div className="flex items-center gap-4 border-b border-border bg-muted/40 px-4 py-3">
                {Array.from({ length: columns }).map((_, i) => (
                    <Skeleton key={i} className="h-3 flex-1" style={{ maxWidth: `${100 / columns}%` }} />
                ))}
            </div>
            <div className="divide-y divide-border/60">
                {Array.from({ length: rows }).map((_, r) => (
                    <div key={r} className="flex items-center gap-4 px-4 py-3.5">
                        {Array.from({ length: columns }).map((_, c) => (
                            <Skeleton
                                key={c}
                                className="h-4 flex-1"
                                style={{ maxWidth: `${100 / columns}%`, opacity: 1 - r * 0.12 }}
                            />
                        ))}
                    </div>
                ))}
            </div>
            <span className="sr-only">Loading table data…</span>
        </div>
    );
}
