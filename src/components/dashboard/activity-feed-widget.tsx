"use client";

import { Clock, Megaphone, UserPlus, Receipt } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export interface ActivityItem {
  id: string;
  type: "payment" | "notice" | "admission";
  title: string;
  description: string;
  timestamp: string;
  formattedTime: string;
  badgeVariant?: "success" | "warning" | "default" | "destructive";
}

interface Props {
  activities: ActivityItem[];
}

export function ActivityFeedWidget({ activities }: Props) {
  return (
    <div className="bg-card rounded-lg border border-border p-4 sm:p-5 shadow-xs flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">
              <Clock size={16} strokeWidth={1.8} />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-foreground tracking-tight">Recent Activity</h3>
              <p className="text-[11px] text-muted-foreground">Institutional event audit log</p>
            </div>
          </div>
          <Badge variant="outline" className="text-[10px] font-mono px-1.5 py-0">
            Live stream
          </Badge>
        </div>

        <div className="space-y-1.5 mt-2">
          {activities.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground">
              No recent institutional activity recorded
            </div>
          ) : (
            activities.slice(0, 5).map((item) => {
              let IconComponent = Clock;

              if (item.type === "payment") {
                IconComponent = Receipt;
              } else if (item.type === "notice") {
                IconComponent = Megaphone;
              } else if (item.type === "admission") {
                IconComponent = UserPlus;
              }

              return (
                <div key={item.id} className="flex items-start gap-2.5 p-2 rounded-md hover:bg-muted/30 transition-colors">
                  <div className="h-6 w-6 rounded bg-muted/60 border border-border/60 flex items-center justify-center text-muted-foreground shrink-0 mt-0.5">
                    <IconComponent size={12} strokeWidth={1.8} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium text-foreground truncate">{item.title}</p>
                      <span className="text-[10px] font-mono text-muted-foreground shrink-0">{item.formattedTime}</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground line-clamp-1">
                      {item.description}
                    </p>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
