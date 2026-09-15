"use client";

import Link from "next/link";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
} from "recharts";
import {
  TrendingUp,
  Banknote,
  Globe,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface CollectionTrendItem {
  date: string;
  formattedDate: string;
  cash: number;
  online: number;
  total: number;
}

interface MethodDistributionItem {
  name: string;
  value: number;
  percentage: number;
  count: number;
  color: string;
}

interface DueByClassItem {
  className: string;
  due: number;
  expected: number;
  collected: number;
}

interface Props {
  totalCollection: number;
  cashCollection: number;
  onlineCollection: number;
  todayCollection: { total: number; cash: number; online: number };
  totalOutstandingDue: number;
  dueByClass: DueByClassItem[];
  onlineGateways: {
    successCount: number;
    pendingCount: number;
    failedCount: number;
  };
  collectionTrend: CollectionTrendItem[];
  methodDistribution: MethodDistributionItem[];
  onDateClick?: (date: string) => void;
}

export function FinanceWidgets({
  totalCollection,
  cashCollection,
  onlineCollection,
  todayCollection,
  totalOutstandingDue,
  dueByClass,
  onlineGateways,
  collectionTrend,
  methodDistribution,
  onDateClick,
}: Props) {
  const maxDue = Math.max(...dueByClass.map((d) => d.due), 1);
  const cashPct = totalCollection > 0 ? Math.round((cashCollection / totalCollection) * 100) : 0;
  const onlinePct = totalCollection > 0 ? 100 - cashPct : 0;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Top Grid: Collection Trend & Payment Channels */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        {/* Collection Trend Chart (Clean 2026 Minimalist Area Timeline) */}
        <div className="lg:col-span-8 bg-card rounded-lg border border-border p-4 sm:p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground">
                  <TrendingUp size={16} strokeWidth={1.8} />
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-foreground tracking-tight">Collection Timeline</h3>
                  <p className="text-[11px] text-muted-foreground">Revenue timeline (Cash vs Online)</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="hidden sm:flex items-center gap-3 text-xs font-mono text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-foreground inline-block" /> Cash
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-muted-foreground inline-block" /> Online
                  </span>
                </div>
                <Button variant="outline" size="xs" asChild className="gap-1 font-medium">
                  <Link href="/finance">
                    Finance Hub <ArrowRight size={11} />
                  </Link>
                </Button>
              </div>
            </div>

            <div className="h-56 sm:h-60 w-full mt-2">
              {collectionTrend.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 text-muted-foreground text-xs">
                  <p>No collection records for this date range.</p>
                  <p className="text-[11px] mt-1 text-muted-foreground/70">Select a wider date range to view historical trend.</p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={collectionTrend}
                    margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    onClick={(e: any) => {
                      if (e && e.activePayload && e.activePayload.length > 0) {
                        const d = e.activePayload[0]?.payload?.date;
                        if (d && onDateClick) onDateClick(d);
                      }
                    }}
                  >
                    <defs>
                      <linearGradient id="colorCashMinimal" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="var(--foreground)" stopOpacity={0.12} />
                        <stop offset="95%" stopColor="var(--foreground)" stopOpacity={0.0} />
                      </linearGradient>
                      <linearGradient id="colorOnlineMinimal" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="var(--muted-foreground)" stopOpacity={0.15} />
                        <stop offset="95%" stopColor="var(--muted-foreground)" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} opacity={0.6} />
                    <XAxis dataKey="formattedDate" stroke="var(--muted-foreground)" opacity={0.6} fontSize={10} tickLine={false} axisLine={false} />
                    <YAxis stroke="var(--muted-foreground)" opacity={0.6} fontSize={10} tickLine={false} axisLine={false} tickFormatter={(v) => `${v >= 1000 ? `${v / 1000}k` : v}`} />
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
                      formatter={(value: any, name: any) => [
                        `BDT ${Number(value).toLocaleString()}`,
                        name === "cash" ? "Cash Desk" : "Online Gateway",
                      ]}
                    />
                    <Area
                      type="monotone"
                      dataKey="cash"
                      stroke="var(--foreground)"
                      strokeWidth={1.8}
                      fillOpacity={1}
                      fill="url(#colorCashMinimal)"
                    />
                    <Area
                      type="monotone"
                      dataKey="online"
                      stroke="var(--muted-foreground)"
                      strokeWidth={1.8}
                      fillOpacity={1}
                      fill="url(#colorOnlineMinimal)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>

        {/* Payment Channels Breakdown (Replaces space-consuming Pie Chart) */}
        <div className="lg:col-span-4 bg-card rounded-lg border border-border p-4 sm:p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 mb-3">
              <div>
                <h3 className="text-sm font-semibold text-foreground tracking-tight">Payment Channels</h3>
                <p className="text-[11px] text-muted-foreground">Cash vs Digital breakdown</p>
              </div>
              <span className="text-xs font-mono font-semibold text-foreground">
                BDT {totalCollection.toLocaleString()}
              </span>
            </div>

            {/* Proportion Strip */}
            <div className="my-3 p-3.5 rounded-md bg-muted/25 border border-border">
              <div className="flex justify-between items-baseline mb-2 text-xs">
                <span className="text-muted-foreground font-medium">Channel Ratio</span>
                <span className="font-mono text-foreground font-semibold">
                  {cashPct}% Cash · {onlinePct}% Digital
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-muted overflow-hidden flex">
                <div
                  className="h-full bg-foreground transition-all duration-500"
                  style={{ width: `${cashPct}%` }}
                  title={`Cash: BDT ${cashCollection.toLocaleString()} (${cashPct}%)`}
                />
                <div
                  className="h-full bg-muted-foreground/60 transition-all duration-500"
                  style={{ width: `${onlinePct}%` }}
                  title={`Online: BDT ${onlineCollection.toLocaleString()} (${onlinePct}%)`}
                />
              </div>
            </div>

            {/* Method Breakdown Rows */}
            <div className="space-y-1.5 mt-2">
              {methodDistribution.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-4">No receipts recorded</p>
              ) : (
                methodDistribution.map((item) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between p-2.5 rounded-md bg-muted/20 border border-border/50 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <div className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                      <span className="font-medium text-foreground">{item.name}</span>
                      <span className="text-[10.5px] text-muted-foreground font-mono">({item.count})</span>
                    </div>
                    <div className="text-right font-mono">
                      <span className="font-semibold text-foreground">BDT {item.value.toLocaleString()}</span>
                      <span className="text-[10.5px] text-muted-foreground ml-1">({item.percentage}%)</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="pt-3 mt-3 border-t border-border/60 text-right">
            <Link href="/finance" className="text-xs text-foreground font-medium hover:text-primary transition-colors inline-flex items-center gap-1">
              View All Transactions <ArrowRight size={11} />
            </Link>
          </div>
        </div>
      </div>

      {/* Secondary Grid: Cash Desk, Online Status, Due by Class */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
        {/* Cash Collection Card */}
        <div className="bg-card rounded-lg border border-border p-4 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground">
                  <Banknote size={15} strokeWidth={1.8} />
                </span>
                <h4 className="text-xs font-semibold text-foreground">Cash Desk Status</h4>
              </div>
              <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                In-Hand
              </span>
            </div>
            <div className="space-y-2 mt-2">
              <div className="p-3 rounded-md bg-muted/25 border border-border">
                <p className="text-[11px] text-muted-foreground">Today&apos;s Cash Intake</p>
                <p className="text-xl font-semibold font-mono text-foreground tabular-nums mt-0.5">BDT {todayCollection.cash.toLocaleString()}</p>
              </div>
              <div className="p-2.5 rounded-md bg-muted/15 border border-border/60 flex justify-between items-center text-xs">
                <div>
                  <p className="text-[10.5px] text-muted-foreground">Period Cash Total</p>
                  <p className="font-semibold font-mono text-foreground tabular-nums">BDT {cashCollection.toLocaleString()}</p>
                </div>
                <Button size="xs" variant="outline" asChild className="text-[11px] gap-1 font-medium">
                  <Link href="/finance/daily-closing">
                    Daily Closing <ArrowRight size={10} />
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Online Payment Gateways */}
        <div className="bg-card rounded-lg border border-border p-4 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground">
                  <Globe size={15} strokeWidth={1.8} />
                </span>
                <h4 className="text-xs font-semibold text-foreground">Digital Gateways</h4>
              </div>
              <span className="text-[11px] font-medium text-muted-foreground">
                SSL / Direct
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 mt-2">
              <div className="p-2.5 rounded-md bg-muted/20 border border-border/60 text-center">
                <div className="flex items-center justify-center text-emerald-600 mb-0.5">
                  <CheckCircle2 size={13} />
                </div>
                <span className="text-sm font-semibold font-mono text-foreground tabular-nums">{onlineGateways.successCount}</span>
                <p className="text-[10px] text-muted-foreground">Success</p>
              </div>
              <div className="p-2.5 rounded-md bg-muted/20 border border-border/60 text-center">
                <div className="flex items-center justify-center text-amber-600 mb-0.5">
                  <Clock size={13} />
                </div>
                <span className="text-sm font-semibold font-mono text-foreground tabular-nums">{onlineGateways.pendingCount}</span>
                <p className="text-[10px] text-muted-foreground">Pending</p>
              </div>
              <div className="p-2.5 rounded-md bg-muted/20 border border-border/60 text-center">
                <div className="flex items-center justify-center text-red-500 mb-0.5">
                  <XCircle size={13} className="text-red-500" />
                </div>
                <span className="text-sm font-semibold font-mono text-foreground tabular-nums">{onlineGateways.failedCount}</span>
                <p className="text-[10px] text-muted-foreground">Failed</p>
              </div>
            </div>
          </div>
          <div className="pt-2.5 mt-2.5 border-t border-border/60 flex justify-between items-center text-xs">
            <span className="text-muted-foreground font-mono text-[11px]">Digital Total: BDT {onlineCollection.toLocaleString()}</span>
            <Link href="/finance/tuition/collect" className="text-foreground font-medium hover:text-primary transition-colors flex items-center gap-0.5 text-xs">
              Collect <ArrowRight size={10} />
            </Link>
          </div>
        </div>

        {/* Outstanding Due by Class */}
        <div className="bg-card rounded-lg border border-border p-4 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground">
                  <AlertCircle size={15} strokeWidth={1.8} />
                </span>
                <h4 className="text-xs font-semibold text-foreground">Outstanding Dues</h4>
              </div>
              <span className="text-xs font-mono font-semibold text-amber-600 dark:text-amber-400">
                BDT {totalOutstandingDue.toLocaleString()}
              </span>
            </div>

            <div className="space-y-2 mt-2">
              {dueByClass.length === 0 ? (
                <div className="py-4 text-center text-xs text-muted-foreground">No outstanding dues calculated</div>
              ) : (
                dueByClass.slice(0, 4).map((d) => {
                  const pct = (d.due / maxDue) * 100;
                  return (
                    <div key={d.className} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-foreground">{d.className}</span>
                        <span className="font-mono font-semibold text-amber-600 dark:text-amber-400 tabular-nums">BDT {d.due.toLocaleString()}</span>
                      </div>
                      <div className="h-1 rounded-full bg-muted overflow-hidden">
                        <div className="h-full rounded-full bg-amber-500 transition-all duration-300" style={{ width: `${Math.max(pct, d.due > 0 ? 5 : 0)}%` }} />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="pt-2.5 mt-2.5 border-t border-border/60 text-right">
            <Link href="/finance/tuition/overdue" className="text-xs font-medium text-foreground hover:text-primary transition-colors inline-flex items-center gap-1">
              Defaulter Register <ArrowRight size={11} />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
