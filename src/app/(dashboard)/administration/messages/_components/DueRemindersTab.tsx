"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  MessageCircle,
  Search,
  Smartphone,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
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
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { TableSkeleton } from "@/components/feedback/table-skeleton";
import { SURFACE_CARD } from "@/components/ui/surface";
import { formatTaka, getMonthName } from "@/lib/finance-utils";
import { getDhakaYearMonth } from "@/lib/date-utils";
import { buildSimSmsUri, buildWhatsAppUrl } from "@/lib/teacher-notify";
import { cn } from "@/lib/utils";

export interface DueClassOption {
  id: string;
  name: string;
}

interface OverdueStudentInfo {
  id: string;
  name?: string | null;
  roll?: string | null;
  phone?: string | null;
}

interface OverdueStudentItem {
  student_id?: string | null;
  student_info?: OverdueStudentInfo | null;
  class_name: string;
  amount_due: number;
  amount_paid: number;
  outstanding: number;
  days_overdue: number;
  unpaid_months?: number[];
}

interface DueRemindersTabProps {
  classes: DueClassOption[];
  schoolName: string;
  initialClassName?: string;
  initialMonth?: string;
  initialYear?: string;
  onStatsChange?: (stats: { count: number; totalOutstanding: number }) => void;
  onDispatched?: () => void;
}

function buildDueReminderCopy(params: {
  schoolName: string;
  studentName: string;
  monthLabel: string;
  outstanding: number;
}): string {
  const amountText = Number(params.outstanding || 0).toLocaleString("en-IN");
  return `${params.schoolName}: Dear guardian, ${params.studentName}'s ${params.monthLabel} tuition fee of BDT ${amountText} is overdue. Please settle at your earliest convenience.`;
}

export function DueRemindersTab({
  classes,
  schoolName,
  initialClassName = "all",
  initialMonth = "all",
  initialYear,
  onStatsChange,
  onDispatched,
}: DueRemindersTabProps) {
  const currentYear = getDhakaYearMonth().year;
  const [selectedClass, setSelectedClass] = useState(initialClassName || "all");
  const [month, setMonth] = useState(initialMonth || "all");
  const [year, setYear] = useState(initialYear || String(currentYear));
  const [search, setSearch] = useState("");

  useEffect(() => {
    setSelectedClass(initialClassName || "all");
  }, [initialClassName]);

  useEffect(() => {
    setMonth(initialMonth || "all");
  }, [initialMonth]);

  useEffect(() => {
    if (initialYear) setYear(initialYear);
  }, [initialYear]);

  const [overdueList, setOverdueList] = useState<OverdueStudentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sendingIds, setSendingIds] = useState<string[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [bulkSending, setBulkSending] = useState(false);
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
  const [singleTarget, setSingleTarget] = useState<{
    studentId: string;
    studentName: string;
    phone: string | null;
    outstanding: number;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const loadOverdue = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setLoadError(null);
    try {
      let url = `/api/finance/tuition/overdue?month=${encodeURIComponent(month)}&year=${encodeURIComponent(year)}`;
      if (selectedClass !== "all") {
        url += `&class_name=${encodeURIComponent(selectedClass)}`;
      }
      const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        data?: OverdueStudentItem[];
        error?: string;
      };
      if (!res.ok || !json.success || !Array.isArray(json.data)) {
        throw new Error(json.error || `Failed to load overdue accounts (${res.status})`);
      }
      setOverdueList(json.data);
      const total = json.data.reduce((sum, item) => sum + Number(item.outstanding || 0), 0);
      onStatsChange?.({ count: json.data.length, totalOutstanding: total });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      const msg = err instanceof Error ? err.message : "Failed to load overdue dues";
      setLoadError(msg);
      setOverdueList([]);
    } finally {
      setLoading(false);
    }
  }, [month, year, selectedClass, onStatsChange]);

  useEffect(() => {
    setSelectedIds([]);
    void loadOverdue();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadOverdue]);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return overdueList;
    return overdueList.filter((item) => {
      const name = (item.student_info?.name || "").toLowerCase();
      const roll = (item.student_info?.roll || "").toLowerCase();
      const phone = (item.student_info?.phone || "").toLowerCase();
      const cls = (item.class_name || "").toLowerCase();
      return name.includes(q) || roll.includes(q) || phone.includes(q) || cls.includes(q);
    });
  }, [overdueList, search]);

  const monthLabel = month === "all" ? "All Months" : getMonthName(Number(month)) || month;
  const totalOutstanding = useMemo(
    () => filteredList.reduce((sum, item) => sum + Number(item.outstanding || 0), 0),
    [filteredList]
  );

  const validTargetItems = useMemo(
    () =>
      filteredList.filter((item) => {
        const sid = item.student_info?.id || item.student_id || "";
        if (!sid) return false;
        return selectedIds.length === 0 || selectedIds.includes(sid);
      }),
    [filteredList, selectedIds]
  );

  const bulkTargetCount = Math.min(validTargetItems.length, 200);

  const toggleSelectAll = () => {
    const allIds = filteredList
      .map((item) => item.student_info?.id || item.student_id || "")
      .filter(Boolean);
    if (selectedIds.length === allIds.length && allIds.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(allIds);
    }
  };

  const toggleSelectOne = (sid: string) => {
    if (!sid) return;
    setSelectedIds((prev) =>
      prev.includes(sid) ? prev.filter((id) => id !== sid) : [...prev, sid]
    );
  };

  const handleSendSingle = async (studentId: string, outstanding: number) => {
    setSendingIds((prev) => [...prev, studentId]);
    try {
      const res = await fetch("/api/finance/tuition/overdue/remind", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId,
          outstanding,
          monthName: monthLabel,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok || !json.success) {
        throw new Error(json.error || `Failed to send reminder (${res.status})`);
      }
      toast.success(json.message || "Due reminder SMS sent");
      onDispatched?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send SMS reminder");
    } finally {
      setSendingIds((prev) => prev.filter((id) => id !== studentId));
    }
  };

  const handleBulkSend = async () => {
    if (validTargetItems.length === 0) {
      toast.info("No overdue students selected");
      return;
    }
    const reminders = validTargetItems.slice(0, 200).map((item) => ({
      studentId: (item.student_info?.id || item.student_id || "") as string,
      outstanding: Number(item.outstanding || 0),
      monthName: monthLabel,
    }));

    setBulkSending(true);
    try {
      const res = await fetch("/api/finance/tuition/overdue/remind", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reminders }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to send bulk reminders");
      }
      toast.success(json.message || "Bulk due reminders dispatched");
      setSelectedIds([]);
      setBulkConfirmOpen(false);
      onDispatched?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send bulk reminders");
    } finally {
      setBulkSending(false);
    }
  };

  const handleCopy = async (sid: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(sid);
      toast.success("Reminder text copied");
      setTimeout(() => {
        setCopiedId((cur) => (cur === sid ? null : cur));
      }, 1600);
    } catch {
      toast.error("Could not copy message");
    }
  };

  return (
    <div className="space-y-4">
      {/* Filter & Bulk Dispatch Bar */}
      <div className={cn(SURFACE_CARD, "p-4 sm:p-5 space-y-4")}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_180px_180px_120px] gap-3 items-end">
          <div className="space-y-1.5">
            <Label htmlFor="due-msg-search" className="text-[13px] font-semibold text-text-secondary">
              Search student
            </Label>
            <div className="relative">
              <Search className="size-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                id="due-msg-search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Name, roll, or phone"
                className="pl-9"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="due-msg-class" className="text-[13px] font-semibold text-text-secondary">
              Class
            </Label>
            <Select value={selectedClass} onValueChange={setSelectedClass}>
              <SelectTrigger id="due-msg-class">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All classes</SelectItem>
                {classes.map((c) => (
                  <SelectItem key={c.id} value={c.name}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="due-msg-month" className="text-[13px] font-semibold text-text-secondary">
              Month
            </Label>
            <Select value={month} onValueChange={setMonth}>
              <SelectTrigger id="due-msg-month">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All months</SelectItem>
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                  <SelectItem key={m} value={String(m)}>
                    {getMonthName(m)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="due-msg-year" className="text-[13px] font-semibold text-text-secondary">
              Year
            </Label>
            <Select value={year} onValueChange={setYear}>
              <SelectTrigger id="due-msg-year">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[currentYear - 1, currentYear, currentYear + 1].map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="pt-3 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-[13px] text-text-secondary tabular-nums">
            <span className="font-semibold text-foreground">
              {filteredList.length} overdue {filteredList.length === 1 ? "account" : "accounts"}
            </span>
            <span className="text-text-muted">Â·</span>
            <span>Total due: {formatTaka(totalOutstanding)}</span>
            {selectedIds.length > 0 && (
              <>
                <span className="text-text-muted">Â·</span>
                <span className="text-primary font-semibold">{selectedIds.length} selected</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={bulkSending || bulkTargetCount === 0}
              onClick={() => setBulkConfirmOpen(true)}
              className="gap-1.5 h-10 sm:h-9"
            >
              {bulkSending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Bell className="size-4" />
              )}
              {selectedIds.length > 0
                ? `Send SMS to selected (${bulkTargetCount})`
                : `Send SMS to all (${bulkTargetCount})`}
            </Button>
          </div>
        </div>
      </div>

      {/* Overdue Queue Table / Mobile Cards */}
      <div className={cn(SURFACE_CARD, "overflow-hidden")}>
        {loading ? (
          <div className="p-4">
            <TableSkeleton rows={6} columns={6} className="border-0 shadow-none" />
          </div>
        ) : loadError ? (
          <div className="p-8 text-center space-y-3">
            <AlertTriangle className="size-8 mx-auto text-destructive/80" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-foreground">Could not load overdue accounts</p>
              <p className="text-[13px] text-text-secondary">{loadError}</p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => void loadOverdue()}>
              Retry
            </Button>
          </div>
        ) : filteredList.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title="No overdue fee reminders needed"
            description="All students matching this filter are up to date on tuition payments."
            className="border-0 shadow-none"
          />
        ) : (
          <>
            {/* Mobile cards */}
            <div className="md:hidden divide-y divide-border">
              {filteredList.map((item, idx) => {
                const sid = item.student_info?.id || item.student_id || "";
                const studentName = item.student_info?.name || "Student";
                const phone = (item.student_info?.phone || "").trim();
                const previewMsg = buildDueReminderCopy({
                  schoolName,
                  studentName,
                  monthLabel,
                  outstanding: item.outstanding,
                });
                const waUrl = buildWhatsAppUrl(phone, previewMsg);
                const smsUri = buildSimSmsUri(phone, previewMsg);

                return (
                  <div key={sid || `due-m-${idx}`} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground truncate">{studentName}</p>
                        <p className="text-[13px] text-text-secondary tabular-nums">
                          {item.class_name} Â· Roll {item.student_info?.roll || "N/A"}
                        </p>
                        <p className="text-[13px] font-mono text-text-muted tabular-nums mt-0.5">
                          {phone || "No guardian phone on file"}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-semibold text-destructive tabular-nums">
                          {formatTaka(item.outstanding)}
                        </p>
                        <Badge
                          variant="outline"
                          className="mt-1 text-[13px] tabular-nums"
                        >
                          {item.days_overdue}d overdue
                        </Badge>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="default"
                        disabled={!sid || !phone || sendingIds.includes(sid)}
                        onClick={() =>
                          setSingleTarget({
                            studentId: sid,
                            studentName,
                            phone: phone || null,
                            outstanding: Number(item.outstanding || 0),
                          })
                        }
                        className="min-h-11 gap-1 text-[13px]"
                      >
                        {sendingIds.includes(sid) ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <Bell className="size-3.5" />
                        )}
                        SMS
                      </Button>

                      {waUrl ? (
                        <Button asChild size="sm" variant="outline" className="min-h-11 gap-1 text-[13px]">
                          <a href={waUrl} target="_blank" rel="noopener noreferrer">
                            <MessageCircle className="size-3.5" />
                            WhatsApp
                          </a>
                        </Button>
                      ) : (
                        <Button type="button" size="sm" variant="outline" disabled className="min-h-11 gap-1 text-[13px]">
                          <MessageCircle className="size-3.5" />
                          WhatsApp
                        </Button>
                      )}

                      {smsUri ? (
                        <Button asChild size="sm" variant="outline" className="min-h-11 gap-1 text-[13px]">
                          <a href={smsUri}>
                            <Smartphone className="size-3.5" />
                            SIM SMS
                          </a>
                        </Button>
                      ) : (
                        <Button type="button" size="sm" variant="outline" disabled className="min-h-11 gap-1 text-[13px]">
                          <Smartphone className="size-3.5" />
                          SIM SMS
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow className="bg-surface-sunken/85 border-border hover:bg-surface-sunken/85">
                    <TableHead className="w-11 text-center">
                      <div className="flex items-center justify-center">
                        <Checkbox
                          aria-label="Select all overdue students"
                          checked={
                            filteredList.length > 0 &&
                            selectedIds.length ===
                              filteredList.filter((i) => i.student_info?.id || i.student_id).length
                          }
                          onCheckedChange={toggleSelectAll}
                        />
                      </div>
                    </TableHead>
                    <TableHead>Student</TableHead>
                    <TableHead>Class</TableHead>
                    <TableHead>Guardian phone</TableHead>
                    <TableHead className="text-right">Outstanding</TableHead>
                    <TableHead className="text-right">Overdue</TableHead>
                    <TableHead className="text-right w-[290px]">Send via</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredList.map((item, idx) => {
                    const sid = item.student_info?.id || item.student_id || "";
                    const studentName = item.student_info?.name || "Student";
                    const phone = (item.student_info?.phone || "").trim();
                    const previewMsg = buildDueReminderCopy({
                      schoolName,
                      studentName,
                      monthLabel,
                      outstanding: item.outstanding,
                    });
                    const waUrl = buildWhatsAppUrl(phone, previewMsg);
                    const smsUri = buildSimSmsUri(phone, previewMsg);
                    const isCopied = copiedId === sid;

                    return (
                      <TableRow
                        key={sid || `due-d-${idx}`}
                        className="border-border hover:bg-[var(--primary-pale)]/55 dark:hover:bg-[var(--accent)]/40"
                      >
                        <TableCell className="text-center">
                          <div className="flex items-center justify-center">
                            <Checkbox
                              aria-label={`Select ${studentName}`}
                              disabled={!sid}
                              checked={Boolean(sid && selectedIds.includes(sid))}
                              onCheckedChange={() => toggleSelectOne(sid)}
                            />
                          </div>
                        </TableCell>
                        <TableCell>
                          <p className="text-sm font-semibold text-foreground">{studentName}</p>
                          <p className="text-[12.5px] text-text-muted tabular-nums">
                            Roll {item.student_info?.roll || "N/A"}
                          </p>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-[12.5px]">
                            {item.class_name}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-[13px] tabular-nums text-text-secondary">
                          {phone || <span className="font-sans text-destructive">Missing phone</span>}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm font-semibold text-destructive tabular-nums">
                          {formatTaka(item.outstanding)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-[12.5px]",
                              item.days_overdue > 30
                                ? "bg-[var(--danger-bg)] text-[var(--danger-text)] border-[var(--danger-border)]"
                                : "bg-[var(--warning-bg)] text-[var(--warning-text)] border-[var(--warning-border)]"
                            )}
                          >
                            {item.days_overdue}d
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={!sid || !phone || sendingIds.includes(sid)}
                              onClick={() =>
                                setSingleTarget({
                                  studentId: sid,
                                  studentName,
                                  phone: phone || null,
                                  outstanding: Number(item.outstanding || 0),
                                })
                              }
                              className="h-8 px-2.5 gap-1 text-[12.5px]"
                            >
                              {sendingIds.includes(sid) ? (
                                <Loader2 className="size-3.5 animate-spin" />
                              ) : (
                                <Bell className="size-3.5" />
                              )}
                              SMS
                            </Button>

                            {waUrl ? (
                              <Button asChild size="sm" variant="outline" className="h-8 px-2.5 gap-1 text-[12.5px]">
                                <a href={waUrl} target="_blank" rel="noopener noreferrer">
                                  <MessageCircle className="size-3.5" />
                                  WhatsApp
                                </a>
                              </Button>
                            ) : (
                              <Button type="button" size="sm" variant="outline" disabled className="h-8 px-2.5 gap-1 text-[12.5px]">
                                <MessageCircle className="size-3.5" />
                                WhatsApp
                              </Button>
                            )}

                            {smsUri && (
                              <Button asChild size="sm" variant="outline" className="h-8 px-2 text-[12.5px]" title="Open in Mobile SIM SMS">
                                <a href={smsUri} aria-label={`Send SIM SMS to ${studentName}`}>
                                  <Smartphone className="size-3.5" />
                                </a>
                              </Button>
                            )}

                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => void handleCopy(sid, previewMsg)}
                              className="h-8 px-2"
                              title="Copy reminder text"
                              aria-label={`Copy reminder text for ${studentName}`}
                            >
                              {isCopied ? (
                                <Check className="size-3.5 text-[var(--success-text)]" />
                              ) : (
                                <Copy className="size-3.5" />
                              )}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </div>

      <ConfirmDialog
        open={bulkConfirmOpen}
        onOpenChange={(open) => {
          if (!bulkSending) setBulkConfirmOpen(open);
        }}
        title={`Send due reminder SMS to ${bulkTargetCount} ${bulkTargetCount === 1 ? "guardian" : "guardians"}`}
        description="Standard SMS gateway charges apply per message. Guardians already reminded today or missing a valid phone number are skipped automatically."
        confirmLabel="Send SMS reminders"
        loading={bulkSending}
        onConfirm={() => void handleBulkSend()}
      />

      <ConfirmDialog
        open={Boolean(singleTarget)}
        onOpenChange={(open) => {
          const busy = Boolean(singleTarget && sendingIds.includes(singleTarget.studentId));
          if (!open && !busy) setSingleTarget(null);
        }}
        title="Send due reminder SMS"
        description={
          singleTarget
            ? `Send an overdue fee reminder for ${singleTarget.studentName} (${singleTarget.phone || "No phone"}) with an outstanding balance of ${formatTaka(singleTarget.outstanding)}.`
            : ""
        }
        confirmLabel="Send SMS"
        loading={Boolean(singleTarget && sendingIds.includes(singleTarget.studentId))}
        onConfirm={() => {
          if (!singleTarget) return;
          const target = singleTarget;
          void handleSendSingle(target.studentId, target.outstanding).finally(() => {
            setSingleTarget(null);
          });
        }}
      />
    </div>
  );
}
