"use client";

import Link from "next/link";
import { AlertCircle, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export interface DashboardAlert {
  id: string;
  priority: "critical" | "warning" | "info";
  title: string;
  description: string;
  actionLabel: string;
  actionHref: string;
}

interface Props {
  alerts: DashboardAlert[];
}

export function AttentionCenter({ alerts }: Props) {
  if (!alerts || alerts.length === 0) return null;

  return (
    <div className="bg-white rounded-[8px] border border-[#E3DFD6] overflow-hidden mb-6" role="region" aria-label="Actionable Alerts Center">
      <div className="flex items-center justify-between px-5 h-[48px] bg-[#F1EEE7] border-b border-[#E3DFD6]">
        <div className="flex items-center gap-2">
          <AlertCircle size={16} className="text-[#7A4F00]" />
          <h3 className="text-[14px] font-semibold text-[#1C2321]">Action Items & Attention Alerts</h3>
        </div>
        <Badge variant="neutral" className="text-[11px]">
          {alerts.length} Pending
        </Badge>
      </div>

      <div className="divide-y divide-[#E3DFD6]">
        {alerts.map((alert) => {
          let badgeVariant: "destructive" | "warning" | "info" = "info";
          let labelText = "Notice";

          if (alert.priority === "critical") {
            badgeVariant = "destructive";
            labelText = "Action Required";
          } else if (alert.priority === "warning") {
            badgeVariant = "warning";
            labelText = "Attention";
          }

          return (
            <div
              key={alert.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:px-5 hover:bg-[#FAF8F3] transition-colors"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <Badge variant={badgeVariant} className="text-[11px]">
                    {labelText}
                  </Badge>
                  <h4 className="text-[14px] font-semibold text-[#1C2321] truncate">{alert.title}</h4>
                </div>
                <p className="text-[13px] text-[#66706B] leading-relaxed line-clamp-1">{alert.description}</p>
              </div>

              <div className="shrink-0 pt-1 sm:pt-0">
                <Button
                  size="sm"
                  variant={alert.priority === "critical" ? "destructive" : "secondary"}
                  asChild
                  className="h-[36px] text-[13px] gap-1.5"
                >
                  <Link href={alert.actionHref}>
                    {alert.actionLabel}
                    <ArrowRight size={13} strokeWidth={1.8} />
                  </Link>
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
