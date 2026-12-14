"use client";

import Link from "next/link";
import { Bell } from "lucide-react";
import { usePromotionReminder } from "@/lib/hooks/usePromotionReminder";
import { Button } from "@/components/ui/button";

type Props = {
  academicYear: string | undefined;
};

export function PromotionBanner({ academicYear }: Props) {
  const { shouldShow, currentYear, dismiss } =
    usePromotionReminder(academicYear);

  if (!shouldShow) return null;

  return (
    <div className="rounded-2xl border border-primary/25 bg-[var(--primary-tint)] px-5 py-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
      <div className="flex items-center gap-2.5 min-w-0">
        <Bell className="size-[18px] text-primary shrink-0" strokeWidth={1.75} />
        <p className="text-sm font-medium text-foreground tabular-nums">
          New calendar year ({currentYear}) detected while session is{" "}
          {academicYear}.
        </p>
      </div>
      <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto shrink-0">
        <Button size="sm" asChild className="w-full sm:w-auto min-w-0">
          <Link href="/promotion">Promote students</Link>
        </Button>
        <Button size="sm" variant="outline" className="w-full sm:w-auto min-w-0" onClick={dismiss}>
          Dismiss
        </Button>
      </div>
    </div>
  );
}
