import { RoutePageSkeleton } from "@/components/feedback/route-page-skeleton";

export default function PortalLoading() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <RoutePageSkeleton variant="dashboard" />
    </div>
  );
}
