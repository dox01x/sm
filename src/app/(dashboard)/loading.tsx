import { Skeleton } from "@/components/ui/skeleton";

export default function DashboardLoading() {
    return (
        <div className="animate-fade" aria-busy="true" aria-label="Loading page">
            <div className="mb-6 pb-2 border-b border-border/40">
                <div className="flex items-center gap-3.5">
                    <Skeleton className="h-10 w-10 rounded-lg" />
                    <div className="space-y-2">
                        <Skeleton className="h-5 w-44" />
                        <Skeleton className="h-3 w-64" />
                    </div>
                    <Skeleton className="ml-auto h-9 w-24 rounded-lg" />
                </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => (
                    <Skeleton key={i} className="h-28 rounded-lg" />
                ))}
            </div>
            <div className="mt-4 grid gap-4 lg:grid-cols-3">
                <Skeleton className="h-64 rounded-lg lg:col-span-2" />
                <Skeleton className="h-64 rounded-lg" />
            </div>
            <span className="sr-only">Loading, please wait…</span>
        </div>
    );
}
