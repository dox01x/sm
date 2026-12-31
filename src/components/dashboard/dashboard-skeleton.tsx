import { Skeleton } from "@/components/ui/skeleton";
import { SURFACE_CARD } from "@/components/ui/surface";

export function DashboardSkeleton() {
  return (
    <div
      className="space-y-6"
      aria-busy="true"
      aria-label="Loading dashboard"
    >
      {/* Editorial Masthead Skeleton */}
      <div className="pb-5 border-b border-border flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div className="space-y-2">
          <div className="flex items-center gap-2.5">
            <Skeleton className="h-9 w-40" />
            <Skeleton className="h-5 w-24 rounded-md" />
          </div>
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Skeleton className="h-10 w-36 rounded-lg" />
          <Skeleton className="h-10 w-36 rounded-lg" />
          <Skeleton className="size-10 rounded-lg" />
          <Skeleton className="h-10 w-28 rounded-lg" />
        </div>
      </div>

      {/* 4-Card KPI Strip Skeleton */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className={`${SURFACE_CARD} p-5 space-y-3`}>
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3.5 w-16" />
            </div>
            <Skeleton className="h-8 w-32" />
            <Skeleton className="h-3.5 w-44 max-w-full" />
          </div>
        ))}
      </div>

      {/* Quick Workflows Strip Skeleton */}
      <div className="flex items-center gap-2 overflow-hidden">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-32 rounded-lg shrink-0" />
        ))}
      </div>

      {/* 8 / 4 Primary Row Skeleton */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className={`${SURFACE_CARD} xl:col-span-8 p-6 space-y-4`}>
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-border">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-8 w-28 rounded-lg" />
          </div>
          <Skeleton className="h-[276px] w-full rounded-xl" />
        </div>
        <div className={`${SURFACE_CARD} xl:col-span-4 p-6 space-y-4`}>
          <Skeleton className="h-5 w-36" />
          <Skeleton className="h-28 w-48 mx-auto rounded-t-full" />
          <div className="space-y-2.5 pt-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-3.5 w-20" />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 3-Column Operations Row Skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-12 gap-5">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className={`${SURFACE_CARD} xl:col-span-4 p-6 space-y-3`}>
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-40 w-full rounded-xl" />
          </div>
        ))}
      </div>

      {/* 7 / 5 Class Ledger & Receipts Row Skeleton */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className={`${SURFACE_CARD} xl:col-span-7 p-6 space-y-3`}>
          <Skeleton className="h-5 w-28" />
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full rounded-lg" />
          ))}
        </div>
        <div className={`${SURFACE_CARD} xl:col-span-5 p-6 space-y-3`}>
          <Skeleton className="h-5 w-36" />
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full rounded-lg" />
          ))}
        </div>
      </div>

      <span className="sr-only">Loading dashboard data, please wait.</span>
    </div>
  );
}
