import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div
      className="min-h-dvh w-full bg-background px-4 py-6 sm:px-6 lg:px-8"
      aria-busy="true"
      aria-label="Loading page"
    >
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex items-center justify-between border-b border-border pb-4">
          <div className="flex items-center gap-3">
            <Skeleton className="size-9 rounded-lg" />
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-3 w-24" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 w-20 rounded-lg" />
            <Skeleton className="h-9 w-24 rounded-lg" />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-10 w-full max-w-lg" />
            <Skeleton className="h-5 w-full max-w-xl" />
            <div className="flex gap-3 pt-2">
              <Skeleton className="h-11 w-36 rounded-lg" />
              <Skeleton className="h-11 w-48 rounded-lg" />
            </div>
          </div>
          <div className="lg:col-span-5">
            <Skeleton className="h-56 w-full rounded-2xl" />
          </div>
        </div>
      </div>
      <span className="sr-only">Loading content...</span>
    </div>
  );
}
