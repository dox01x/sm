"use client";

import Link from "next/link";
import { AlertTriangle, ArrowRight } from "lucide-react";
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
    <div className="space-y-2.5" role="region" aria-label="Actionable Alerts Center">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <AlertTriangle size={14} strokeWidth={1.8} className="text-warning" />
          <span className="text-foreground font-semibold">Attention Center</span>
          <Badge variant="outline" className="text-[10px] font-mono px-1.5 py-0">
            {alerts.length}
          </Badge>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {alerts.map((alert) => {
          let borderStyle = "border-border";
          const bgStyle = "bg-card";
          let priorityLabel = "Info";
          let badgeVariant: "default" | "secondary" | "destructive" | "outline" | "warning" = "outline";

          if (alert.priority === "critical") {
            borderStyle = "border-destructive/40 bg-error-soft/20 hover:border-destructive/60";
            priorityLabel = "Action Required";
            badgeVariant = "destructive";
          } else if (alert.priority === "warning") {
            borderStyle = "border-warning/30 bg-warning-soft/20 hover:border-warning/50";
            priorityLabel = "Notice";
            badgeVariant = "warning";
          }

          return (
            <div
              key={alert.id}
              className={`p-3.5 rounded-lg border ${borderStyle} ${bgStyle} shadow-xs flex flex-col justify-between transition-all duration-150`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <Badge variant={badgeVariant} className="text-[10px] uppercase font-mono font-medium px-1.5 py-0">
                    {priorityLabel}
                  </Badge>
                </div>
                <h3 className="text-xs font-semibold text-foreground leading-snug line-clamp-1">{alert.title}</h3>
                <p className="text-[11.5px] text-muted-foreground mt-1 line-clamp-2 leading-relaxed">{alert.description}</p>
              </div>

              <div className="pt-2.5 mt-2 flex items-center justify-end">
                <Button
                  size="xs"
                  variant={alert.priority === "critical" ? "destructive" : "outline"}
                  asChild
                  className="text-xs h-7 gap-1 font-medium"
                >
                  <Link href={alert.actionHref}>
                    {alert.actionLabel}
                    <ArrowRight size={11} strokeWidth={1.8} />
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
