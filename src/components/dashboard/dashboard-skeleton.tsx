import { Skeleton } from "@/components/ui/skeleton";
import { DASH_CARD } from "./dashboard-chrome";

export function DashboardSkeleton() {
  return (
    <div
      className="space-y-6"
      aria-busy="true"
      aria-label="Loading dashboard"
    >
      {/* Masthead skeleton */}
      <div className="pb-4 border-b border-border flex flex-col xl:flex-row xl:items-end xl:justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-9 w-44 rounded-lg" />
          <Skeleton className="h-4 w-72 max-w-full rounded-md" />
        </div>
        <div className="grid grid-cols-2 sm:flex items-center gap-2">
          <Skeleton className="h-10 w-full sm:w-36 rounded-lg" />
          <Skeleton className="h-10 w-full sm:w-36 rounded-lg" />
          <Skeleton className="h-10 w-24 rounded-lg" />
          <Skeleton className="h-10 w-32 rounded-lg" />
        </div>
      </div>

      {/* KPI Strip skeleton */}
      <div
        className={`${DASH_CARD} overflow-hidden grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 xl:divide-x divide-border`}
      >
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="p-5 sm:p-6 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-4 w-28 rounded" />
              <Skeleton className="h-5 w-16 rounded-md" />
            </div>
            <Skeleton className="h-8 w-32 rounded-md" />
            <div className="space-y-1.5 pt-2">
              <Skeleton className="h-3.5 w-36 rounded" />
              <Skeleton className="h-3.5 w-28 rounded" />
            </div>
          </div>
        ))}
      </div>

      {/* Primary 8/4 Analytics Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className={`${DASH_CARD} xl:col-span-8 p-5 sm:p-6 space-y-4`}>
          <div className="flex items-center justify-between border-b border-border pb-3.5">
            <div className="flex gap-5">
              <Skeleton className="h-5 w-28 rounded" />
              <Skeleton className="h-5 w-28 rounded" />
            </div>
            <Skeleton className="h-8 w-32 rounded-lg" />
          </div>
          <Skeleton className="h-[276px] w-full rounded-xl" />
          <div className="flex items-center justify-between pt-3 border-t border-border">
            <Skeleton className="h-4 w-40 rounded" />
            <Skeleton className="h-4 w-24 rounded" />
          </div>
        </div>

        <div className={`${DASH_CARD} xl:col-span-4 p-5 sm:p-6 space-y-5`}>
          <div className="space-y-2">
            <Skeleton className="h-5 w-24 rounded" />
            <Skeleton className="h-8 w-36 rounded-md" />
            <Skeleton className="h-4 w-48 rounded" />
          </div>
          <div className="space-y-2.5 pt-4 border-t border-border">
            <Skeleton className="h-4 w-full rounded" />
            <Skeleton className="h-4 w-full rounded" />
            <Skeleton className="h-4 w-full rounded" />
            <Skeleton className="h-5 w-full rounded pt-2" />
          </div>
          <div className="grid grid-cols-3 gap-3 pt-4 border-t border-border">
            <Skeleton className="h-12 w-full rounded-lg" />
            <Skeleton className="h-12 w-full rounded-lg" />
            <Skeleton className="h-12 w-full rounded-lg" />
          </div>
        </div>
      </div>

      {/* Secondary 7/5 Data Row */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <Skeleton className="xl:col-span-7 h-72 rounded-2xl" />
        <Skeleton className="xl:col-span-5 h-72 rounded-2xl" />
      </div>

      <span className="sr-only">Loading dashboard data, please wait.</span>
    </div>
  );
}
