"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Download, History, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { TableSkeleton } from "@/components/feedback/table-skeleton";
import { SURFACE_CARD } from "@/components/ui/surface";
import { cn } from "@/lib/utils";

interface SmsLogItem {
  id: string;
  student_id: string | null;
  student_name: string | null;
  student_roll: string | null;
  phone: string;
  sms_type: string;
  category: string;
  message: string;
  status: string;
  gateway: string | null;
  sent_date: string;
  created_at: string;
}

const CATEGORY_LABELS: Record<string, string> = {
  overdue: "Due reminder",
  attendance: "Attendance",
  exam_duty: "Exam duty",
  result_publish: "Result",
  broadcast: "Broadcast",
  payment: "Payment receipt",
  salary: "Payroll",
  thread: "Conversation",
  other: "Other",
};

interface DeliveryLogTabProps {
  refreshSignal?: number;
}

export function DeliveryLogTab({ refreshSignal = 0 }: DeliveryLogTabProps) {
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState("all");
  const [days, setDays] = useState("30");
  const [search, setSearch] = useState("");

  const [logs, setLogs] = useState<SmsLogItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (category !== "all") qs.set("category", category);
      if (status !== "all") qs.set("status", status);
      if (days !== "all") qs.set("days", days);
      if (search.trim()) qs.set("q", search.trim());

      const res = await fetch(`/api/administration/messages/logs?${qs.toString()}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        logs?: SmsLogItem[];
        error?: string;
      };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load delivery log");
      }
      setLogs(json.logs || []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load delivery log");
    } finally {
      setLoading(false);
    }
  }, [category, status, days, search]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs, refreshSignal]);

  const handleExportCsv = () => {
    if (logs.length === 0) return;
    const escapeCell = (val: string) => {
      const safe = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const headers = ["Date", "Recipient", "Phone", "Category", "Status", "Gateway", "Message"];
    const rows = logs.map((l) => [
      new Date(l.created_at).toLocaleString("en-GB"),
      l.student_name || "Direct recipient",
      l.phone,
      CATEGORY_LABELS[l.category] || l.category,
      l.status,
      l.gateway || "",
      l.message,
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.map(escapeCell).join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `message-delivery-log-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className={cn(SURFACE_CARD, "p-4 flex flex-col lg:flex-row lg:items-center gap-3")}>
        <div className="relative flex-1 min-w-[200px]">
          <Search className="size-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search recipient, phone, or message"
            className="pl-9"
          />
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2.5">
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger className="sm:w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              <SelectItem value="overdue">Due reminders</SelectItem>
              <SelectItem value="attendance">Attendance alerts</SelectItem>
              <SelectItem value="exam_duty">Exam duties</SelectItem>
              <SelectItem value="result_publish">Result alerts</SelectItem>
              <SelectItem value="broadcast">Broadcast &amp; direct</SelectItem>
              <SelectItem value="payment">Payment receipts</SelectItem>
              <SelectItem value="salary">Payroll slips</SelectItem>
              <SelectItem value="thread">Conversations</SelectItem>
            </SelectContent>
          </Select>

          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="sm:w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All status</SelectItem>
              <SelectItem value="sent">Sent</SelectItem>
              <SelectItem value="failed">Failed</SelectItem>
            </SelectContent>
          </Select>

          <Select value={days} onValueChange={setDays}>
            <SelectTrigger className="sm:w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">Last 7 days</SelectItem>
              <SelectItem value="30">Last 30 days</SelectItem>
              <SelectItem value="90">Last 90 days</SelectItem>
              <SelectItem value="all">All time</SelectItem>
            </SelectContent>
          </Select>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={logs.length === 0}
            onClick={handleExportCsv}
            className="h-10 sm:h-9 gap-1.5"
          >
            <Download className="size-3.5" />
            Export CSV
          </Button>
        </div>
      </div>

      <div className={cn(SURFACE_CARD, "overflow-hidden")}>
        {loading ? (
          <div className="p-4">
            <TableSkeleton rows={6} columns={5} className="border-0 shadow-none" />
          </div>
        ) : logs.length === 0 ? (
          <EmptyState
            icon={History}
            title="No delivery logs found"
            description="Sent SMS reminders, attendance alerts, and broadcasts will be recorded here automatically."
            className="border-0 shadow-none"
          />
        ) : (
          <>
            {/* Mobile stacked log list */}
            <div className="md:hidden divide-y divide-border">
              {logs.map((log) => (
                <div key={log.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">
                        {log.student_name || "Direct recipient"}
                      </p>
                      <p className="text-[12.5px] font-mono text-text-muted tabular-nums">
                        {log.phone}
                      </p>
                    </div>
                    <Badge
                      variant="outline"
                      className={cn(
                        "shrink-0 text-[13px]",
                        log.status === "sent"
                          ? "bg-[var(--success-bg)] text-[var(--success-text)] border-[var(--success-border)]"
                          : "bg-[var(--danger-bg)] text-[var(--danger-text)] border-[var(--danger-border)]"
                      )}
                    >
                      {log.status === "sent" ? "Sent" : "Failed"}
                    </Badge>
                  </div>
                  <p className="text-[13px] text-foreground leading-relaxed">{log.message}</p>
                  <div className="flex items-center justify-between gap-2 text-[13px] text-text-muted tabular-nums">
                    <Badge variant="outline" className="text-[13px]">
                      {CATEGORY_LABELS[log.category] || log.category}
                    </Badge>
                    <span>
                      {new Date(log.created_at).toLocaleString("en-GB", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow className="bg-surface-sunken/85 border-border hover:bg-surface-sunken/85">
                    <TableHead className="w-[155px]">Date &amp; time</TableHead>
                    <TableHead className="w-[190px]">Recipient</TableHead>
                    <TableHead className="w-[130px]">Category</TableHead>
                    <TableHead>Message</TableHead>
                    <TableHead className="w-[110px] text-right">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {logs.map((log) => (
                    <TableRow key={log.id} className="border-border">
                      <TableCell className="text-[12.5px] text-text-secondary tabular-nums whitespace-nowrap">
                        {new Date(log.created_at).toLocaleString("en-GB", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </TableCell>
                      <TableCell>
                        <p className="text-sm font-medium text-foreground truncate max-w-[180px]">
                          {log.student_name || "Direct recipient"}
                        </p>
                        <p className="text-[13px] font-mono text-text-muted tabular-nums">
                          {log.phone}
                        </p>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[13px]">
                          {CATEGORY_LABELS[log.category] || log.category}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-[13px] text-foreground max-w-[420px]">
                        <p className="line-clamp-2 leading-relaxed">{log.message}</p>
                      </TableCell>
                      <TableCell className="text-right">
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[13px]",
                            log.status === "sent"
                              ? "bg-[var(--success-bg)] text-[var(--success-text)] border-[var(--success-border)]"
                              : "bg-[var(--danger-bg)] text-[var(--danger-text)] border-[var(--danger-border)]"
                          )}
                        >
                          {log.status === "sent" ? "Sent" : "Failed"}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
