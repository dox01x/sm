"use client";

import Link from "next/link";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
} from "recharts";
import { CalendarCheck, ArrowRight, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface AttendanceToday {
  dateLabel: string;
  present: number;
  absent: number;
  total: number;
  rate: number;
}

interface ClassAttendanceItem {
  className: string;
  rate: number;
  present: number;
  total: number;
}

interface AttendanceTrendItem {
  date: string;
  formattedDate: string;
  present: number;
  absent: number;
  rate: number;
}

interface Props {
  today: AttendanceToday;
  classAttendance: ClassAttendanceItem[];
  lowAttendanceClasses: ClassAttendanceItem[];
  attendanceTrend: AttendanceTrendItem[];
  onClassClick?: (className: string) => void;
}

export function AttendanceWidgets({
  today,
  classAttendance,
  lowAttendanceClasses,
  attendanceTrend,
  onClassClick,
}: Props) {
  const presentPct = today.total > 0 ? Math.round((today.present / today.total) * 100) : 0;
  const absentPct = today.total > 0 ? 100 - presentPct : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
      {/* Attendance Summary & Linear Breakdown */}
      <div className="lg:col-span-5 bg-card rounded-lg border border-border p-4 sm:p-5 shadow-xs flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">
                <CalendarCheck size={16} strokeWidth={1.8} />
              </span>
              <div>
                <h3 className="text-sm font-semibold text-foreground tracking-tight">Daily Attendance</h3>
                <p className="text-[11px] text-muted-foreground">{today.dateLabel}</p>
              </div>
            </div>
            <Badge
              variant={today.rate >= 80 ? "default" : today.rate >= 60 ? "secondary" : "destructive"}
              className="text-[11px] font-mono font-medium px-2 py-0.5"
            >
              {today.rate}% Attendance
            </Badge>
          </div>

          {/* Big Number & Proportion Bar */}
          <div className="my-3 p-3.5 rounded-md bg-muted/25 border border-border">
            <div className="flex items-baseline justify-between mb-2">
              <div>
                <span className="text-2xl sm:text-3xl font-semibold font-mono text-foreground tracking-tight tabular-nums">
                  {today.present}
                </span>
                <span className="text-xs text-muted-foreground ml-1.5">
                  / {today.total} present
                </span>
              </div>
              <span className="text-xs font-mono font-medium text-success">
                {presentPct}% Present
              </span>
            </div>

            {/* Linear Proportion Bar (Replaces space-consuming Donut) */}
            <div className="w-full h-2 rounded-full bg-muted overflow-hidden flex">
              <div
                className="h-full bg-success transition-all duration-500"
                style={{ width: `${presentPct}%` }}
                title={`Present: ${today.present} (${presentPct}%)`}
              />
              <div
                className="h-full bg-destructive transition-all duration-500"
                style={{ width: `${absentPct}%` }}
                title={`Absent: ${today.absent} (${absentPct}%)`}
              />
            </div>

            {/* Metric Tags */}
            <div className="grid grid-cols-3 gap-2 mt-3 pt-2.5 border-t border-border/60 text-center">
              <div>
                <span className="text-[10px] text-muted-foreground block uppercase tracking-wider">Present</span>
                <span className="text-xs font-semibold font-mono text-success">
                  {today.present}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-muted-foreground block uppercase tracking-wider">Absent</span>
                <span className="text-xs font-semibold font-mono text-destructive">
                  {today.absent}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-muted-foreground block uppercase tracking-wider">Enrolled</span>
                <span className="text-xs font-semibold font-mono text-foreground">
                  {today.total}
                </span>
              </div>
            </div>
          </div>

          {/* Multi-day Attendance Trend Sparkline */}
          {attendanceTrend.length > 1 && (
            <div className="mt-3 pt-3 border-t border-border/60">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-medium text-muted-foreground">Attendance Timeline (%)</span>
                <span className="text-[10px] font-mono text-muted-foreground">Last {attendanceTrend.length} days</span>
              </div>
              <div className="h-20 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={attendanceTrend} margin={{ top: 4, right: 4, left: -28, bottom: 0 }}>
                    <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} opacity={0.6} />
                    <XAxis dataKey="formattedDate" stroke="var(--muted-foreground)" opacity={0.6} fontSize={9} tickLine={false} axisLine={false} />
                    <YAxis domain={[0, 100]} stroke="var(--muted-foreground)" opacity={0.6} fontSize={9} tickLine={false} axisLine={false} ticks={[0, 50, 100]} />
                    <RechartsTooltip
                      contentStyle={{
                        backgroundColor: "var(--card)",
                        color: "var(--card-foreground)",
                        border: "1px solid var(--border)",
                        borderRadius: "6px",
                        fontSize: "11px",
                        padding: "4px 8px",
                        boxShadow: "var(--shadow-xs)",
                      }}
                      // eslint-disable-next-line @typescript-eslint/no-explicit-any
                      formatter={(val: any) => [`${val}%`, "Rate"]}
                    />
                    <Line
                      type="monotone"
                      dataKey="rate"
                      stroke="#0F766E"
                      strokeWidth={2}
                      dot={false}
                      activeDot={{ r: 3, stroke: "var(--background)", strokeWidth: 2 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>

        <div className="pt-3 mt-2 border-t border-border/60 flex items-center justify-between">
          <Button variant="outline" size="xs" asChild className="gap-1 font-medium">
            <Link href="/attendance">
              Take Attendance <ArrowRight size={12} />
            </Link>
          </Button>
          <Button variant="ghost" size="xs" asChild className="text-muted-foreground hover:text-foreground text-xs">
            <Link href="/attendance">
              View History
            </Link>
          </Button>
        </div>
      </div>

      {/* Class-wise Comparison & Anomalies */}
      <div className="lg:col-span-7 bg-card rounded-lg border border-border p-4 sm:p-5 shadow-xs flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-3 mb-3">
            <div>
              <h3 className="text-sm font-semibold text-foreground tracking-tight">Class-wise Attendance</h3>
              <p className="text-[11px] text-muted-foreground">Class breakdown & anomalies</p>
            </div>
            {lowAttendanceClasses.length > 0 && (
              <Badge variant="outline" className="text-[10.5px] font-medium border-warning/30 text-warning bg-warning-soft gap-1">
                <AlertTriangle size={11} /> {lowAttendanceClasses.length} Low
              </Badge>
            )}
          </div>

          <div className="space-y-1.5">
            {classAttendance.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                No class attendance recorded for this period
              </div>
            ) : (
              classAttendance.slice(0, 6).map((c) => {
                const isLow = c.rate < 75;
                return (
                  <div
                    key={c.className}
                    onClick={() => onClassClick && onClassClick(c.className)}
                    className={`flex items-center gap-3 px-3 py-2 rounded-md transition-colors cursor-pointer border ${
                      isLow
                        ? "bg-warning-soft/20 hover:bg-warning-soft/40 border-warning/30"
                        : "bg-muted/15 hover:bg-muted/40 border-border/50"
                    }`}
                  >
                    <div className="w-24 sm:w-28 shrink-0">
                      <p className="text-xs font-medium text-foreground truncate">{c.className}</p>
                      <p className="text-[10px] text-muted-foreground font-mono">{c.present}/{c.total} present</p>
                    </div>

                    <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isLow ? "bg-amber-500" : c.rate >= 85 ? "bg-emerald-500" : "bg-primary"
                        }`}
                        style={{ width: `${Math.max(c.rate, 3)}%` }}
                      />
                    </div>

                    <span
                      className={`text-xs font-mono font-medium w-12 text-right tabular-nums ${
                        isLow ? "text-amber-600 dark:text-amber-400" : "text-foreground"
                      }`}
                    >
                      {c.rate}%
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="pt-3 mt-3 border-t border-border/60 flex items-center justify-between text-xs text-muted-foreground">
          <span>Click any class to filter active view</span>
          <Link href="/attendance" className="font-medium text-foreground hover:text-primary transition-colors flex items-center gap-1">
            Detailed Roster <ArrowRight size={12} />
          </Link>
        </div>
      </div>
    </div>
  );
}
