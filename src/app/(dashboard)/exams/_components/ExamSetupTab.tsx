"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Building2, Coins, Medal, ArrowUpRight } from "lucide-react";
import type { GradingRule } from "@/lib/database.types";
import { cn } from "@/lib/utils";
import { DASH_CARD } from "@/components/dashboard/dashboard-chrome";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RoomsTab } from "./RoomsTab";
import { GradingTab } from "./GradingTab";
import { useUserRole } from "@/lib/hooks/use-user-role";

export type ExamSetupSection = "rooms" | "grading";

interface ExamSetupTabProps {
  initialSection?: ExamSetupSection;
  gradingRules: GradingRule[];
  loading: boolean;
  supabase: ReturnType<typeof import("@/lib/supabase/client").createClient>;
  onRefresh: () => void;
  refreshNonce?: number;
}

export function ExamSetupTab({
  initialSection = "rooms",
  gradingRules,
  loading,
  supabase,
  onRefresh,
  refreshNonce = 0,
}: ExamSetupTabProps) {
  const [section, setSection] = useState<ExamSetupSection>(initialSection);
  const { role } = useUserRole();
  const canAccessSettings = role === "super_admin" || role === "admin";

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  return (
    <div className="space-y-5">
      <div
        className={cn(
          DASH_CARD,
          "px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        )}
      >
        <div className="flex items-center gap-3 flex-wrap">
          <SegmentedControl
            ariaLabel="School-wide examination setup section"
            value={section}
            onValueChange={(v) => setSection(v as ExamSetupSection)}
            options={[
              {
                value: "rooms",
                label: "Rooms & halls",
                icon: <Building2 className="size-3.5" strokeWidth={1.75} />,
              },
              {
                value: "grading",
                label: "Grading scale",
                icon: <Medal className="size-3.5" strokeWidth={1.75} />,
              },
            ]}
          />
          <Badge variant="neutral">Applies across all examinations</Badge>
        </div>

        {canAccessSettings && (
          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-10 sm:h-9 rounded-lg border-border-strong bg-card w-full sm:w-auto justify-center gap-1.5"
          >
            <Link href="/settings?tab=exam_rates">
              <Coins className="size-3.5 text-text-secondary" strokeWidth={1.75} />
              <span>Duty &amp; paper checking rates</span>
              <ArrowUpRight className="size-3.5 text-text-muted" strokeWidth={1.75} />
            </Link>
          </Button>
        )}
      </div>

      {section === "rooms" ? (
        <RoomsTab key={`setup-rooms-${refreshNonce}`} />
      ) : (
        <GradingTab
          gradingRules={gradingRules}
          loading={loading}
          supabase={supabase}
          onRefresh={onRefresh}
        />
      )}
    </div>
  );
}
