import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { AdmitCardsWorkspace } from "./_components/admit-cards-workspace";

function AdmitCardsFallback() {
  return (
    <div className="space-y-5">
      <Skeleton className="h-16 w-full rounded-2xl" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Skeleton className="h-20 rounded-xl" />
        <Skeleton className="h-20 rounded-xl" />
        <Skeleton className="h-20 rounded-xl" />
        <Skeleton className="h-20 rounded-xl" />
      </div>
      <Skeleton className="h-96 w-full rounded-2xl" />
    </div>
  );
}

export default function AdmitCardsPage() {
  return (
    <Suspense fallback={<AdmitCardsFallback />}>
      <AdmitCardsWorkspace />
    </Suspense>
  );
}
