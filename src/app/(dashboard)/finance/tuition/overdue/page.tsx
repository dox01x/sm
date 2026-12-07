'use client';

import { Suspense, useEffect, useState, useCallback, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { createClient } from '@/lib/supabase/client';
import { CLASS_COLUMNS } from '@/lib/supabase/select-columns';
import { Loader2 as SpinnerGap, Search as MagnifyingGlass, AlertTriangle, CheckCircle2, ExternalLink as ArrowSquareOut, Bell, Printer } from "lucide-react";
import { formatTaka, getMonthName } from '@/lib/finance-utils';
import { getDhakaYearMonth } from '@/lib/date-utils';
import { getCachedSchoolInfo } from '@/lib/cache/master-data-cache';
import { printHtml } from '@/lib/print-utils';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { TableSkeleton } from '@/components/feedback/table-skeleton';
import { Skeleton } from '@/components/ui/skeleton';
import type { Class } from '@/lib/database.types';
import Link from 'next/link';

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

interface OverdueApiResponse {
  success?: boolean;
  data?: OverdueStudentItem[];
  error?: string;
}

function OverdueTuitionContent() {
  const [classes, setClasses] = useState<Pick<Class, 'id' | 'name' | 'numeric_value'>[]>([]);
  const [overdueList, setOverdueList] = useState<OverdueStudentItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sendingReminders, setSendingReminders] = useState<string[]>([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [bulkReminding, setBulkReminding] = useState(false);
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
  const [singleRemindTarget, setSingleRemindTarget] = useState<{
    studentId: string;
    studentName: string;
    guardianPhone: string | null;
    outstanding: number;
  } | null>(null);

  const searchParams = useSearchParams();
  const currentYear = getDhakaYearMonth().year;

  const [selectedClass, setSelectedClass] = useState(searchParams.get('class_name') || 'all');
  const [month, setMonth] = useState(searchParams.get('month') || 'all');
  const [year, setYear] = useState(searchParams.get('year') || currentYear.toString());

  const abortControllerRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    const fetchClasses = async () => {
      const { data, error } = await supabase.from('classes').select(CLASS_COLUMNS).order('numeric_value');
      if (cancelled) return;
      if (error) {
        toast.error(error.message || "Failed to load classes");
        return;
      }
      if (data) {
        setClasses(data);
      }
    };
    void fetchClasses();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadOverdue = useCallback(async () => {
    if (!month || !year) {
      toast.error("Month and year are required");
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const reqId = ++requestIdRef.current;

    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 25000);

    setLoading(true);
    setLoadError(null);
    try {
      let url = `/api/finance/tuition/overdue?month=${encodeURIComponent(month)}&year=${encodeURIComponent(year)}`;
      if (selectedClass !== 'all') {
        url += `&class_name=${encodeURIComponent(selectedClass)}`;
      }
      const res = await fetch(url, { signal: controller.signal, cache: 'no-store' });
      let data: OverdueApiResponse = {};
      try {
        data = (await res.json()) as OverdueApiResponse;
      } catch {
        data = { success: false, error: `Server returned status ${res.status}` };
      }
      if (reqId !== requestIdRef.current) return;
      if (res.ok && data.success && Array.isArray(data.data)) {
        setOverdueList(data.data);
      } else {
        const message = data.error || `Failed to load overdue dues (${res.status})`;
        setLoadError(message);
        setOverdueList([]);
        toast.error(message);
      }
    } catch (err: unknown) {
      if (reqId !== requestIdRef.current) return;
      if (err instanceof DOMException && err.name === 'AbortError' && !timedOut) return;
      const message = timedOut
        ? "Request timed out while loading overdue dues. Please retry."
        : "Unable to load overdue dues. Please check your connection and try again.";
      setLoadError(message);
      setOverdueList([]);
      toast.error(message);
    } finally {
      clearTimeout(timeoutId);
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [month, year, selectedClass]);

  // Auto-run the query on first load and filter changes with AbortController cleanup
  useEffect(() => {
    void loadOverdue();
    return () => {
      requestIdRef.current += 1;
      abortControllerRef.current?.abort();
      setLoading(false);
    };
  }, [loadOverdue]);

  const sendReminder = async (studentId: string | undefined, outstanding: number) => {
    if (!studentId) return;
    setSendingReminders(prev => [...prev, studentId]);
    try {
      const res = await fetch("/api/finance/tuition/overdue/remind", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId,
          outstanding,
          monthName: month === 'all' ? 'All Months' : getMonthName(Number(month))
        })
      });
      let data: { success?: boolean; error?: string } = {};
      try {
        data = (await res.json()) as { success?: boolean; error?: string };
      } catch {
        data = { success: false, error: `Server returned status ${res.status}` };
      }
      if (res.ok && data.success) {
        toast.success("SMS reminder sent successfully.");
      } else {
        toast.error(data.error || `Failed to send SMS reminder (${res.status})`);
      }
    } catch {
      toast.error("Failed to send reminder");
    } finally {
      setSendingReminders(prev => prev.filter(id => id !== studentId));
    }
  };

  const totalOutstanding = overdueList.reduce((s, item) => s + (item.outstanding || 0), 0);

  const bulkTargetCount = (() => {
    const targets = overdueList.filter((item) => {
      const sid = item.student_info?.id || item.student_id || '';
      if (!sid) return false;
      return selectedStudentIds.length === 0 || selectedStudentIds.includes(sid);
    });
    return Math.min(targets.length, 200);
  })();

  const totalAllValidTargets = overdueList.filter(
    (item) => Boolean(item.student_info?.id || item.student_id)
  ).length;

  const handleBulkRemind = async () => {
    const targets = overdueList.filter((item) => {
      const sid = item.student_info?.id || item.student_id || '';
      if (!sid) return false;
      return selectedStudentIds.length === 0 || selectedStudentIds.includes(sid);
    });
    if (targets.length === 0) {
      toast.info("No students with valid IDs to remind");
      return;
    }
    const reminders = targets.slice(0, 200).map((item) => ({
      studentId: (item.student_info?.id || item.student_id || '') as string,
      outstanding: Number(item.outstanding || 0),
      monthName: month === 'all' ? 'All Months' : (getMonthName(Number(month)) || month),
    }));
    setBulkReminding(true);
    try {
      const res = await fetch('/api/finance/tuition/overdue/remind', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reminders }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        data?: { sentCount?: number; skippedCooldown?: number; skippedNoPhone?: number; failedCount?: number };
        message?: string;
        error?: string;
      };
      if (res.ok && json.success) {
        const sent = json.data?.sentCount ?? 0;
        const skipped = (json.data?.skippedCooldown ?? 0) + (json.data?.skippedNoPhone ?? 0);
        toast.success(
          json.message ||
            `Sent ${sent} reminder SMS${skipped ? ` (${skipped} skipped)` : ''}`
        );
        setSelectedStudentIds([]);
        setBulkConfirmOpen(false);
      } else {
        toast.error(json.error || "Failed to send bulk reminders");
      }
    } catch {
      toast.error("Failed to trigger bulk reminders");
    } finally {
      setBulkReminding(false);
    }
  };

  const toggleSelectAll = () => {
    const allIds = overdueList
      .map((item) => item.student_info?.id || item.student_id || '')
      .filter(Boolean);
    if (selectedStudentIds.length === allIds.length && allIds.length > 0) {
      setSelectedStudentIds([]);
    } else {
      setSelectedStudentIds(allIds);
    }
  };

  const toggleSelectStudent = (sid: string) => {
    if (!sid) return;
    setSelectedStudentIds((prev) =>
      prev.includes(sid) ? prev.filter((id) => id !== sid) : [...prev, sid]
    );
  };

  const handlePrintReport = async () => {
    if (overdueList.length === 0) return;
    const [schoolInfo, { generateOverdueReportHtml }] = await Promise.all([
      getCachedSchoolInfo(),
      import('@/lib/print'),
    ]);
    const formatUnpaidPeriod = (months?: number[]) => {
      if (Array.isArray(months) && months.length > 0) {
        const sorted = [...months].sort((a, b) => a - b);
        if (sorted.length > 3) {
          return `${getMonthName(sorted[0]).slice(0, 3)}–${getMonthName(sorted[sorted.length - 1]).slice(0, 3)} (${sorted.length} mo)`;
        }
        return sorted.map((m) => getMonthName(m).slice(0, 3)).join(', ');
      }
      return month === 'all' ? 'Up to Current Month' : getMonthName(Number(month)) || month;
    };
    const rows = overdueList.map((item) => ({
      studentId: null,
      studentName: item.student_info?.name || 'Student',
      roll: item.student_info?.roll || null,
      className: item.class_name,
      guardianPhone: item.student_info?.phone || null,
      unpaidMonths: formatUnpaidPeriod(item.unpaid_months),
      totalDue: Number(item.amount_due || 0),
      totalPaid: Number(item.amount_paid || 0),
      balanceDue: Number(item.outstanding || 0),
    }));
    const html = generateOverdueReportHtml(
      rows,
      {
        className: selectedClass !== 'all' ? selectedClass : undefined,
        monthLabel: month === 'all' ? 'All Months' : getMonthName(Number(month)) || month,
        academicYear: year,
        totalStudents: overdueList.length,
        totalOutstanding,
      },
      schoolInfo
    );
    printHtml(html);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={AlertTriangle}
        title="Outstanding Dues"
        actions={
          overdueList.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-col items-end gap-0.5">
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  disabled={bulkReminding || bulkTargetCount === 0}
                  onClick={() => setBulkConfirmOpen(true)}
                  title="Sends SMS reminders via the configured SMS gateway (standard SMS charges apply)"
                  className="gap-1.5 min-h-[44px] sm:min-h-0"
                >
                  {bulkReminding ? (
                    <SpinnerGap className="h-4 w-4 animate-spin" />
                  ) : (
                    <Bell className="h-4 w-4" />
                  )}
                  {selectedStudentIds.length > 0
                    ? selectedStudentIds.length > 200
                      ? `Remind First 200 of ${selectedStudentIds.length}`
                      : `Remind Selected (${selectedStudentIds.length})`
                    : overdueList.length > 200
                      ? `Remind First 200 of ${overdueList.length}`
                      : `Remind All (${overdueList.length})`}
                </Button>
                <span className="text-[10.5px] text-muted-foreground">
                  Bulk SMS · Gateway charges apply
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handlePrintReport()}
                className="gap-1.5 min-h-[44px] sm:min-h-0"
              >
                <Printer className="h-4 w-4" />
                Print Report
              </Button>
            </div>
          ) : undefined
        }
      />

      {/* Filters */}
      <Card className="bg-card rounded-lg border border-border shadow-none">
        <CardContent className="p-4 flex flex-col md:flex-row items-stretch md:items-end gap-3">
          <div className="space-y-1.5 w-full md:w-48">
            <Label htmlFor="overdue-filter-class" className="text-xs font-semibold text-muted-foreground px-0.5">Class</Label>
            <Select name="class_name" value={selectedClass} onValueChange={setSelectedClass}>
              <SelectTrigger id="overdue-filter-class" className="h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Classes</SelectItem>
                {classes.map(c => <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 w-full md:w-48">
            <Label htmlFor="overdue-filter-month" className="text-xs font-semibold text-muted-foreground px-0.5">Month</Label>
            <Select name="month" value={month} onValueChange={setMonth}>
              <SelectTrigger id="overdue-filter-month" className="h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Months (All-Time)</SelectItem>
                {Array.from({ length: 12 }, (_, i) => i + 1).map(m => (
                  <SelectItem key={m} value={m.toString()}>{getMonthName(m)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 w-full md:w-32">
            <Label htmlFor="overdue-filter-year" className="text-xs font-semibold text-muted-foreground px-0.5">Year</Label>
            <Select name="year" value={year} onValueChange={setYear}>
              <SelectTrigger id="overdue-filter-year" className="h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                {[currentYear - 1, currentYear, currentYear + 1].map(y => (
                  <SelectItem key={y} value={y.toString()}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={() => void loadOverdue()} disabled={loading} size="sm" className="w-full md:w-auto min-h-[44px] md:min-h-0 px-4">
            {loading ? <SpinnerGap size={15} strokeWidth={2} className="mr-2 animate-spin" /> : <MagnifyingGlass size={15} strokeWidth={2.5} className="mr-2" />}
            Search
          </Button>
          {overdueList.length > 0 && (
            <div className="w-full md:w-auto md:ml-auto flex items-center justify-center md:justify-start gap-2 bg-destructive/10 border border-destructive/20 px-3 py-2 rounded-md mt-2 md:mt-0">
              <AlertTriangle size={15} strokeWidth={2.5} className="text-destructive" />
              <span className="text-xs font-semibold text-destructive">
                {overdueList.length} {overdueList.length === 1 ? "student" : "students"} • {formatTaka(totalOutstanding)}
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* List */}
      <Card className="bg-card rounded-lg border border-border shadow-none overflow-hidden">
        <CardContent className="p-0">
          {loading ? (
            <>
              <div className="md:hidden divide-y divide-border" aria-busy="true">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1.5 flex-1">
                        <Skeleton className="h-4 w-40" />
                        <Skeleton className="h-3 w-28" />
                      </div>
                      <Skeleton className="h-5 w-16 rounded-full" />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <Skeleton className="h-12 w-full rounded-md" />
                      <Skeleton className="h-12 w-full rounded-md" />
                      <Skeleton className="h-12 w-full rounded-md" />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Skeleton className="h-10 w-full rounded-md" />
                      <Skeleton className="h-10 w-full rounded-md" />
                    </div>
                  </div>
                ))}
                <span className="sr-only">Loading overdue students…</span>
              </div>
              <div className="hidden md:block p-4">
                <TableSkeleton rows={6} columns={7} className="border-0 shadow-none" />
              </div>
            </>
          ) : loadError ? (
            <div className="text-center py-14 px-4 text-muted-foreground space-y-3">
              <AlertTriangle size={40} strokeWidth={1.5} className="mx-auto text-destructive/70" />
              <div>
                <p className="font-bold text-foreground">Could not load overdue dues</p>
                <p className="text-xs text-muted-foreground mt-1">{loadError}</p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => void loadOverdue()}>
                Retry
              </Button>
            </div>
          ) : overdueList.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={CheckCircle2}
                title="No overdue students found"
                description="All student accounts are currently up to date for this selection."
              />
            </div>
          ) : (
            <>
              {/* Mobile Stacked Card View */}
              <div className="md:hidden divide-y divide-border">
                {overdueList.map((item, idx) => {
                  const sid = item.student_info?.id || item.student_id || '';
                  return (
                    <div key={sid || `overdue-card-${idx}`} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-bold text-sm text-foreground truncate">{item.student_info?.name || 'Unknown Student'}</p>
                          <div className="flex items-center gap-2 mt-1 flex-wrap">
                            <span className="text-[11px] font-semibold text-muted-foreground">Roll: {item.student_info?.roll || 'N/A'}</span>
                            <Badge variant="outline" className="bg-muted text-muted-foreground border-border text-[10px] uppercase font-bold tracking-widest px-2 py-0.5 shadow-none">
                              {item.class_name}
                            </Badge>
                          </div>
                        </div>
                        <Badge variant="outline" className={`shrink-0 uppercase tracking-widest font-bold shadow-none px-2 py-0.5 text-[10px] ${item.days_overdue > 30 ? 'bg-[var(--danger-bg)] text-[var(--danger-text)] border-[var(--danger-border)]' : 'bg-[var(--warning-bg)] text-[var(--warning-text)] border-[var(--warning-border)]'}`}>
                          {item.days_overdue}d overdue
                        </Badge>
                      </div>

                      <div className="grid grid-cols-3 gap-2 rounded-md bg-muted/30 border border-border p-2.5">
                        <div>
                          <p className="text-[10px] uppercase font-semibold text-muted-foreground">Due</p>
                          <p className="font-mono font-bold text-xs text-foreground tabular-nums mt-0.5">{formatTaka(item.amount_due)}</p>
                        </div>
                        <div>
                          <p className="text-[10px] uppercase font-semibold text-muted-foreground">Paid</p>
                          <p className="font-mono font-bold text-xs text-muted-foreground tabular-nums mt-0.5">{formatTaka(item.amount_paid)}</p>
                        </div>
                        <div>
                          <p className="text-[10px] uppercase font-semibold text-destructive">Outstanding</p>
                          <p className="font-mono font-bold text-xs text-destructive tabular-nums mt-0.5">{formatTaka(item.outstanding)}</p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            if (!sid) return;
                            setSingleRemindTarget({
                              studentId: sid,
                              studentName: item.student_info?.name || 'Unknown Student',
                              guardianPhone: item.student_info?.phone || null,
                              outstanding: Number(item.outstanding || 0),
                            });
                          }}
                          disabled={!sid || sendingReminders.includes(sid)}
                          className="min-h-[44px] px-3 rounded-lg border-border bg-card hover:bg-muted text-foreground shadow-none text-xs gap-1.5"
                        >
                          {sid && sendingReminders.includes(sid) ? (
                            <SpinnerGap size={14} strokeWidth={2} className="animate-spin text-muted-foreground" />
                          ) : (
                            <Bell size={14} strokeWidth={2} />
                          )}
                          Remind
                        </Button>
                        <Button asChild size="sm" variant="default" className="min-h-[44px] px-3 shadow-none text-xs gap-1.5">
                          <Link href={`/finance/tuition/collect?student_id=${encodeURIComponent(sid)}`}>
                            Collect <ArrowSquareOut className="w-3.5 h-3.5" />
                          </Link>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table View */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/30 border-border hover:bg-muted/30">
                      <TableHead className="w-10 text-center">
                        <div className="flex items-center justify-center">
                          <Checkbox
                            aria-label="Select all overdue students"
                            checked={
                              overdueList.length > 0 &&
                              selectedStudentIds.length === overdueList.filter((i) => i.student_info?.id || i.student_id).length
                            }
                            onCheckedChange={() => toggleSelectAll()}
                          />
                        </div>
                      </TableHead>
                      <TableHead className="tracking-widest">Student</TableHead>
                      <TableHead className="tracking-widest">Class</TableHead>
                      <TableHead className="tracking-widest text-right">Due</TableHead>
                      <TableHead className="tracking-widest text-right">Paid</TableHead>
                      <TableHead className="tracking-widest text-right">Outstanding</TableHead>
                      <TableHead className="tracking-widest text-right">Days</TableHead>
                      <TableHead className="w-48"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {overdueList.map((item, idx) => {
                      const sid = item.student_info?.id || item.student_id || '';
                      return (
                        <TableRow key={sid || `overdue-row-${idx}`} className="group border-border hover:bg-[var(--surface-hover)]">
                          <TableCell className="text-center">
                            <div className="flex items-center justify-center">
                              <Checkbox
                                aria-label={`Select ${item.student_info?.name || 'student'}`}
                                disabled={!sid}
                                checked={Boolean(sid && selectedStudentIds.includes(sid))}
                                onCheckedChange={() => toggleSelectStudent(sid)}
                              />
                            </div>
                          </TableCell>
                          <TableCell>
                            <p className="font-bold text-sm text-foreground group-hover:text-primary transition-colors">{item.student_info?.name || 'Unknown Student'}</p>
                            <p className="text-[10px] font-bold text-text-muted">Roll: {item.student_info?.roll || 'N/A'}</p>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="bg-muted text-muted-foreground border-border text-[10px] uppercase font-bold tracking-widest px-2 py-0.5 shadow-none">{item.class_name}</Badge>
                          </TableCell>
                          <TableCell className="text-right font-mono font-bold text-foreground text-sm tabular-nums">{formatTaka(item.amount_due)}</TableCell>
                          <TableCell className="text-right font-mono font-bold text-muted-foreground text-sm tabular-nums">{formatTaka(item.amount_paid)}</TableCell>
                          <TableCell className="text-right font-mono font-semibold text-destructive text-sm tabular-nums">{formatTaka(item.outstanding)}</TableCell>
                          <TableCell className="text-right">
                            <Badge variant="outline" className={`uppercase tracking-widest font-bold shadow-none px-2 py-0.5 text-[10px] ${item.days_overdue > 30 ? 'bg-[var(--danger-bg)] text-[var(--danger-text)] border-[var(--danger-border)]' : 'bg-[var(--warning-bg)] text-[var(--warning-text)] border-[var(--warning-border)]'}`}>
                              {item.days_overdue}d
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center gap-2 justify-end">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  if (!sid) return;
                                  setSingleRemindTarget({
                                    studentId: sid,
                                    studentName: item.student_info?.name || 'Unknown Student',
                                    guardianPhone: item.student_info?.phone || null,
                                    outstanding: Number(item.outstanding || 0),
                                  });
                                }}
                                disabled={!sid || sendingReminders.includes(sid)}
                                className="h-8 px-3 rounded-lg border-border bg-card hover:bg-muted text-foreground shadow-none text-[10px] gap-1.5"
                              >
                                {sid && sendingReminders.includes(sid) ? (
                                  <SpinnerGap size={12} strokeWidth={2} className="animate-spin text-muted-foreground" />
                                ) : (
                                  <Bell size={12} strokeWidth={2} />
                                )}
                                Remind
                              </Button>
                              <Button asChild size="sm" variant="outline" className="h-8 px-3 border-border bg-card hover:bg-muted text-foreground shadow-none text-[10px] gap-1.5">
                                <Link href={`/finance/tuition/collect?student_id=${encodeURIComponent(sid)}`}>
                                  Collect <ArrowSquareOut className="w-3 h-3" />
                                </Link>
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
        </CardContent>
      </Card>
      <ConfirmDialog
        open={bulkConfirmOpen}
        onOpenChange={(open) => {
          if (!bulkReminding) setBulkConfirmOpen(open);
        }}
        title={`Send SMS Reminders to ${bulkTargetCount} Guardian${bulkTargetCount === 1 ? "" : "s"}?`}
        description={
          `Standard SMS gateway charges apply for each message sent.${
            selectedStudentIds.length > 200
              ? ` Note: Bulk dispatch is capped at 200 students per batch (${selectedStudentIds.length} selected).`
              : selectedStudentIds.length === 0 && totalAllValidTargets > 200
                ? ` Note: Bulk dispatch is capped at 200 students per batch (${totalAllValidTargets} overdue total).`
                : ""
          } Guardians on 24-hour cooldown or without a valid phone number will be skipped automatically.`
        }
        confirmLabel="Send SMS Reminders"
        loading={bulkReminding}
        onConfirm={() => {
          void handleBulkRemind();
        }}
      />
      <ConfirmDialog
        open={Boolean(singleRemindTarget)}
        onOpenChange={(open) => {
          const isSendingCurrent = Boolean(
            singleRemindTarget && sendingReminders.includes(singleRemindTarget.studentId)
          );
          if (!open && !isSendingCurrent) {
            setSingleRemindTarget(null);
          }
        }}
        title="Send SMS Payment Reminder?"
        description={
          singleRemindTarget
            ? `Send an overdue fee reminder SMS for ${singleRemindTarget.studentName} (${singleRemindTarget.guardianPhone ? `Guardian phone: ${singleRemindTarget.guardianPhone}` : "No guardian phone on file"}) with an overdue balance of ${formatTaka(singleRemindTarget.outstanding)}. Standard SMS gateway charges apply.`
            : ""
        }
        confirmLabel="Send SMS Reminder"
        loading={Boolean(
          singleRemindTarget && sendingReminders.includes(singleRemindTarget.studentId)
        )}
        onConfirm={() => {
          if (!singleRemindTarget) return;
          const target = singleRemindTarget;
          void sendReminder(target.studentId, target.outstanding).finally(() => {
            setSingleRemindTarget(null);
          });
        }}
      />
    </div>
  );
}

export default function OverdueTuitionPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-14 w-full rounded-lg" />
          <TableSkeleton rows={6} columns={7} />
        </div>
      }
    >
      <OverdueTuitionContent />
    </Suspense>
  );
}
